use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};
use tauri_plugin_fs::FsExt;

#[derive(Clone, Serialize, Deserialize)]
pub struct Space {
    id: String,
    name: String,
    root: String,
    source: Option<String>,
    #[serde(default)]
    synced: bool,
}
#[derive(Serialize)]
pub struct SpaceFile {
    pub path: String,
    pub relative: String,
    pub document: bool,
}
fn registry(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir.join("spaces.json"))
}
fn read_spaces(app: &AppHandle) -> Result<Vec<Space>, String> {
    let mut path = registry(app)?;
    if !path.exists() {
        path = path.with_file_name("projects.json");
    }
    if !path.exists() {
        return Ok(vec![]);
    }
    serde_json::from_slice(&fs::read(path).map_err(|e| e.to_string())?).map_err(|e| e.to_string())
}
fn write_spaces(app: &AppHandle, spaces: &[Space]) -> Result<(), String> {
    let path = registry(app)?;
    let temp = path.with_extension(format!("{}.tmp", std::process::id()));
    fs::write(
        &temp,
        serde_json::to_vec(spaces).map_err(|e| e.to_string())?,
    )
    .map_err(|e| e.to_string())?;
    fs::rename(temp, path).map_err(|e| e.to_string())
}
fn space(app: &AppHandle, id: &str) -> Result<Space, String> {
    read_spaces(app)?
        .into_iter()
        .find(|p| p.id == id)
        .ok_or("Space not found".into())
}
fn output_dir(app: &AppHandle, p: &Space) -> Result<PathBuf, String> {
    let root = Path::new(&p.root);
    if root.is_dir() {
        Ok(root.join(if p.synced {
            "documents"
        } else {
            ".mermaid-diagrams"
        }))
    } else {
        Ok(app
            .path()
            .app_data_dir()
            .map_err(|e| e.to_string())?
            .join("space-diagrams")
            .join(&p.id))
    }
}
fn grant(app: &AppHandle, path: &Path) -> Result<(), String> {
    if let Some(scope) = app.try_fs_scope() {
        if path.is_dir() {
            scope
                .allow_directory(path, true)
                .map_err(|e| e.to_string())?;
        } else {
            scope.allow_file(path).map_err(|e| e.to_string())?;
        }
    }
    Ok(())
}
#[tauri::command]
pub fn list_spaces(app: AppHandle) -> Result<Vec<Space>, String> {
    read_spaces(&app)
}
#[tauri::command]
pub async fn connect_space(
    app: AppHandle,
    name: String,
    location: String,
    kind: String,
) -> Result<Space, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if name.trim().is_empty() { return Err("Enter a space name".into()); }
        let id = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|e| e.to_string())?.as_nanos().to_string();
        let (root, source) = if kind == "repository" {
            if !location.starts_with("https://") || location.contains(['\n', '\r']) { return Err("Use an HTTPS repository URL. For an authenticated repository, connect an existing local checkout.".into()); }
            let target = registry(&app)?.parent().ok_or("Invalid space directory")?.join("repositories").join(&id);
            fs::create_dir_all(target.parent().ok_or("Invalid repository directory")?).map_err(|e| e.to_string())?;
            let output = Command::new("git").args(["-c", "core.hooksPath=/dev/null", "clone", "--depth", "1", "--single-branch", "--", &location])
                .arg(&target).env("GIT_TERMINAL_PROMPT", "0").env("GCM_INTERACTIVE", "never").output().map_err(|e| e.to_string())?;
            if !output.status.success() { let _ = fs::remove_dir_all(&target); return Err(format!("Could not clone repository: {}", String::from_utf8_lossy(&output.stderr))); }
            (target, Some(location.clone()))
        } else if kind == "new" {
            if name.contains(['/', '\\']) || name == "." || name == ".." { return Err("Use a simple folder name".into()); }
            let target = Path::new(&location).join(&name);
            fs::create_dir(&target).map_err(|e| e.to_string())?;
            (target, None)
        } else if kind == "folder" || kind == "synced" || kind == "file" { (PathBuf::from(&location), None) }
        else { return Err("Unknown space type".into()); };
        let root = fs::canonicalize(root).map_err(|e| e.to_string())?;
        let mut spaces = read_spaces(&app)?;
        if let Some(existing) = spaces.iter().find(|p| Path::new(&p.root) == root) { grant(&app, &root)?; return Ok(existing.clone()); }
        let p = Space { id, name: name.trim().to_string(), root: root.to_string_lossy().into_owned(), source, synced: kind == "synced" };
        grant(&app, &root)?;
        spaces.push(p.clone()); write_spaces(&app, &spaces)?; Ok(p)
    }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn manage_space(app: AppHandle, id: String, name: Option<String>) -> Result<(), String> {
    let mut spaces = read_spaces(&app)?;
    if let Some(name) = name {
        if name.trim().is_empty() {
            return Err("Enter a name".into());
        }
        let p = spaces
            .iter_mut()
            .find(|p| p.id == id)
            .ok_or("Space not found")?;
        p.name = name.trim().to_string();
    } else {
        spaces.retain(|p| p.id != id);
    }
    write_spaces(&app, &spaces)
}
fn excluded(path: &Path) -> bool {
    let name = path
        .file_name()
        .unwrap_or_default()
        .to_string_lossy()
        .to_lowercase();
    name.starts_with('.') && name != ".mermaid-diagrams"
        || matches!(
            name.as_str(),
            "node_modules" | "target" | "dist" | "build" | "vendor" | "coverage" | "__pycache__"
        )
        || name.contains("credential")
        || name.contains("secret")
        || name.contains("private-key")
        || name.contains("lock.")
        || name.ends_with(".lock")
}
fn supported(path: &Path) -> (bool, bool) {
    let ext = path
        .extension()
        .unwrap_or_default()
        .to_string_lossy()
        .to_lowercase();
    let document = matches!(ext.as_str(), "mmd" | "mermaid" | "md" | "markdown");
    let code = matches!(
        ext.as_str(),
        "rs" | "ts"
            | "tsx"
            | "js"
            | "jsx"
            | "mjs"
            | "py"
            | "go"
            | "java"
            | "kt"
            | "swift"
            | "c"
            | "cpp"
            | "h"
            | "cs"
            | "rb"
            | "php"
            | "vue"
            | "svelte"
            | "sql"
            | "proto"
            | "graphql"
            | "toml"
    );
    (document, code)
}
fn walk(path: &Path, base: &Path, entries: &mut Vec<SpaceFile>, visited: &mut usize, depth: usize) {
    if *visited >= 20000 || entries.len() >= 2000 || depth > 30 || excluded(path) {
        return;
    }
    *visited += 1;
    let Ok(meta) = fs::symlink_metadata(path) else {
        return;
    };
    if meta.file_type().is_symlink() {
        return;
    }
    if meta.is_dir() {
        if let Ok(children) = fs::read_dir(path) {
            for child in children.flatten() {
                walk(&child.path(), base, entries, visited, depth + 1);
                if *visited >= 20000 || entries.len() >= 2000 {
                    break;
                }
            }
        }
    } else if meta.is_file() {
        let (document, code) = supported(path);
        if document || code {
            entries.push(SpaceFile {
                path: path.to_string_lossy().into_owned(),
                relative: path
                    .strip_prefix(base)
                    .unwrap_or(path)
                    .to_string_lossy()
                    .into_owned(),
                document,
            });
        }
    }
}
#[tauri::command]
pub async fn space_files(app: AppHandle, id: String) -> Result<Vec<SpaceFile>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let p = space(&app, &id)?;
        let root = Path::new(&p.root);
        grant(&app, root)?;
        let mut entries = vec![];
        let mut visited = 0;
        walk(
            root,
            if root.is_dir() {
                root
            } else {
                root.parent().unwrap_or(root)
            },
            &mut entries,
            &mut visited,
            0,
        );
        if root.is_file() {
            let out = output_dir(&app, &p)?;
            if out.exists() {
                grant(&app, &out)?;
                walk(&out, &out, &mut entries, &mut visited, 0);
            }
        }
        // Recursive glob permissions intentionally skip dot-directories on
        // Linux. Grant each listed document explicitly, including documents
        // in .mermaid-diagrams, before exposing it as an openable file.
        for entry in entries.iter().filter(|entry| entry.document) {
            let path = Path::new(&entry.path);
            grant(&app, path)?;
            if let Some(scope) = app.try_fs_scope() {
                if !scope.is_allowed(path) {
                    return Err(format!(
                        "Space file access was not granted: {}",
                        path.display()
                    ));
                }
            }
        }
        entries.sort_by(|a, b| a.relative.cmp(&b.relative));
        Ok(entries)
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub fn save_space_diagram(
    app: AppHandle,
    id: String,
    name: String,
    content: String,
) -> Result<String, String> {
    if name.is_empty()
        || name.contains(['/', '\\'])
        || name.starts_with('.')
        || !supported(Path::new(&name)).0
    {
        return Err("Choose a .mmd, .mermaid or .md filename without folders".into());
    }
    let p = space(&app, &id)?;
    let dir = output_dir(&app, &p)?;
    if fs::symlink_metadata(&dir)
        .map(|meta| meta.file_type().is_symlink())
        .unwrap_or(false)
    {
        return Err("The diagram output folder must not be a symbolic link".into());
    }
    fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    let path = dir.join(name);
    // Never overwrite an existing diagram silently.
    use std::io::Write;
    let mut file = fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
        .map_err(|e| e.to_string())?;
    file.write_all(content.as_bytes())
        .map_err(|e| e.to_string())?;
    grant(&app, &path)?;
    Ok(path.to_string_lossy().into_owned())
}
#[tauri::command]
pub fn space_context(app: AppHandle, id: String, paths: Vec<String>) -> Result<String, String> {
    if paths.is_empty() || paths.len() > 40 {
        return Err("Select between 1 and 40 source files".into());
    }
    let p = space(&app, &id)?;
    let root = fs::canonicalize(&p.root).map_err(|e| e.to_string())?;
    let mut text = String::new();
    for path in paths {
        let path = fs::canonicalize(path).map_err(|e| e.to_string())?;
        if !(path == root || (root.is_dir() && path.starts_with(&root)))
            || path
                .strip_prefix(&root)
                .unwrap_or(&path)
                .components()
                .any(|part| excluded(Path::new(part.as_os_str())))
            || (!supported(&path).0 && !supported(&path).1)
        {
            return Err("Selected file is outside the space or excluded".into());
        }
        if fs::metadata(&path).map_err(|e| e.to_string())?.len() > 128000 {
            return Err(format!(
                "{} is too large; select a smaller file",
                path.display()
            ));
        }
        let source = fs::read_to_string(&path).map_err(|e| e.to_string())?;
        if source.contains('\0') {
            return Err("Binary content is not supported".into());
        }
        let base = if root.is_dir() {
            root.as_path()
        } else {
            root.parent().unwrap_or(&root)
        };
        let relative = path
            .strip_prefix(base)
            .unwrap_or(&path)
            .display()
            .to_string();
        text.push_str(&format!(
            "\n--- FILE: {relative} ---\n{source}\n--- END FILE ---\n"
        ));
        if text.len() > 100000 {
            return Err("Selection exceeds 100 KB. Narrow the scope or select fewer files.".into());
        }
    }
    Ok(text)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn file_scan_includes_documents_and_code_but_excludes_secrets_dependencies_and_links() {
        let root = std::env::temp_dir().join(format!(
            "mermaid-space-test-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir_all(root.join("src")).unwrap();
        fs::create_dir_all(root.join("node_modules")).unwrap();
        fs::create_dir_all(root.join(".mermaid-diagrams")).unwrap();
        for name in [
            "README.md",
            "src/app.ts",
            "src/credentials.ts",
            "node_modules/index.js",
            ".env",
            ".mermaid-diagrams/flow.mmd",
        ] {
            fs::write(root.join(name), "test").unwrap();
        }
        #[cfg(unix)]
        std::os::unix::fs::symlink(root.join("src/app.ts"), root.join("linked.ts")).unwrap();
        let mut entries = vec![];
        walk(&root, &root, &mut entries, &mut 0, 0);
        let paths: Vec<_> = entries.iter().map(|e| e.relative.as_str()).collect();
        assert_eq!(entries.len(), 3);
        assert!(paths.contains(&"src/app.ts"));
        assert!(paths.contains(&"README.md"));
        assert!(paths.contains(&".mermaid-diagrams/flow.mmd"));
        assert!(
            entries
                .iter()
                .find(|e| e.relative == "README.md")
                .unwrap()
                .document
        );
        assert!(
            !entries
                .iter()
                .find(|e| e.relative == "src/app.ts")
                .unwrap()
                .document
        );
        fs::remove_dir_all(root).unwrap();
    }
}

pub(crate) fn register_imported(
    app: &AppHandle,
    name: String,
    root: PathBuf,
    synced: bool,
) -> Result<Space, String> {
    let id = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|e| e.to_string())?
        .as_nanos()
        .to_string();
    let p = Space {
        id,
        name,
        root: root.to_string_lossy().into_owned(),
        source: None,
        synced,
    };
    grant(app, &root)?;
    let mut spaces = read_spaces(app)?;
    spaces.push(p.clone());
    write_spaces(app, &spaces)?;
    Ok(p)
}
