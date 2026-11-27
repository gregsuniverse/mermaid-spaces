use serde::{Deserialize, Serialize};
use std::{
    collections::HashSet,
    fs,
    io::{Read, Write},
    path::{Component, Path, PathBuf},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::AppHandle;
use zip::{write::SimpleFileOptions, ZipArchive, ZipWriter};
#[derive(Serialize, Deserialize)]
struct Manifest {
    format: u32,
    name: String,
    documents: Vec<String>,
}
fn safe(name: &str) -> bool {
    !name.contains(['\\', ':'])
        && name
            .split('/')
            .all(|s| !s.is_empty() && s != "." && s != "..")
        && name.starts_with("documents/")
        && Path::new(name).components().all(|c| {
            matches!(c, Component::Normal(_)) && !c.as_os_str().to_string_lossy().starts_with('.')
        })
        && matches!(
            Path::new(name).extension().and_then(|s| s.to_str()),
            Some("mmd" | "mermaid" | "md" | "markdown")
        )
}
fn validate(m: &Manifest) -> Result<(), String> {
    let mut seen = HashSet::new();
    if m.format != 1
        || m.name.trim().is_empty()
        || m.name.len() > 200
        || m.documents.is_empty()
        || m.documents.len() > 500
        || m.documents
            .iter()
            .any(|p| !safe(p) || !seen.insert(p.to_lowercase()))
    {
        return Err("Invalid Space manifest or unsafe/duplicate document path".into());
    }
    Ok(())
}
fn decode<R: Read + std::io::Seek>(
    reader: R,
) -> Result<(Manifest, Vec<(String, Vec<u8>)>), String> {
    let mut zip = ZipArchive::new(reader).map_err(|e| e.to_string())?;
    if zip.len() > 1001 {
        return Err("Too many ZIP entries".into());
    }
    let mut manifest = None;
    let mut docs = vec![];
    let mut total = 0;
    let mut seen = HashSet::new();
    for i in 0..zip.len() {
        let file = zip.by_index(i).map_err(|e| e.to_string())?;
        let name = file.name().to_string();
        if file
            .unix_mode()
            .map(|m| m & 0o170000 == 0o120000)
            .unwrap_or(false)
        {
            return Err("ZIP symlinks are not allowed".into());
        }
        if file.is_dir() {
            if name.contains(['\\', ':'])
                || !Path::new(&name)
                    .components()
                    .all(|c| matches!(c, Component::Normal(_)))
            {
                return Err("Unsafe ZIP directory".into());
            }
            continue;
        }
        if (name != "mermaid-space.json" && !safe(&name))
            || !seen.insert(name.to_lowercase())
            || file.size() > 5_000_000
        {
            return Err("Unsupported, duplicate or oversized ZIP entry".into());
        }
        let mut bytes = vec![];
        file.take(5_000_001)
            .read_to_end(&mut bytes)
            .map_err(|e| e.to_string())?;
        total += bytes.len();
        if bytes.len() > 5_000_000 || total > 50_000_000 {
            return Err("Space exceeds 50 MB total / 5 MB per file".into());
        }
        if name == "mermaid-space.json" {
            manifest = Some(bytes);
        } else {
            if std::str::from_utf8(&bytes)
                .map(|s| s.contains('\0'))
                .unwrap_or(true)
            {
                return Err("Documents must be UTF-8 text".into());
            }
            docs.push((name, bytes));
        }
    }
    let m: Manifest = serde_json::from_slice(&manifest.ok_or("Missing mermaid-space.json")?)
        .map_err(|e| e.to_string())?;
    validate(&m)?;
    let mut actual: Vec<_> = docs.iter().map(|d| d.0.clone()).collect();
    actual.sort();
    let mut expected = m.documents.clone();
    expected.sort();
    if actual != expected {
        return Err("ZIP does not match the Space manifest".into());
    }
    Ok((m, docs))
}
#[tauri::command]
pub async fn export_space_zip(
    app: AppHandle,
    id: String,
    name: String,
    paths: Vec<String>,
    destination: String,
) -> Result<(), String> {
    if paths.is_empty() || paths.len() > 500 {
        return Err("Choose 1–500 saved documents".into());
    }
    let allowed = crate::spaces::space_files(app, id).await?;
    tauri::async_runtime::spawn_blocking(move || {
        let mut docs = vec![];
        let mut total = 0;
        for path in paths {
            let entry = allowed
                .iter()
                .find(|f| f.document && f.path == path)
                .ok_or("File is not a Space document")?;
            let relative = entry.relative.replace('\\', "/");
            let relative = relative
                .strip_prefix(".mermaid-diagrams/")
                .or_else(|| relative.strip_prefix("documents/"))
                .unwrap_or(&relative);
            let target = format!("documents/{relative}");
            let file = fs::File::open(&path).map_err(|e| e.to_string())?;
            let mut bytes = vec![];
            file.take(5_000_001)
                .read_to_end(&mut bytes)
                .map_err(|e| e.to_string())?;
            total += bytes.len();
            if bytes.len() > 5_000_000 || total > 50_000_000 {
                return Err("Selection exceeds 50 MB total / 5 MB per file".into());
            }
            if std::str::from_utf8(&bytes)
                .map(|s| s.contains('\0'))
                .unwrap_or(true)
            {
                return Err("Only UTF-8 text documents can be shared".into());
            }
            docs.push((target, bytes));
        }
        let manifest = Manifest {
            format: 1,
            name,
            documents: docs.iter().map(|d| d.0.clone()).collect(),
        };
        validate(&manifest)?;
        let destination = PathBuf::from(destination);
        let temp = destination.with_extension(format!(
            "{}.tmp",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_err(|e| e.to_string())?
                .as_nanos()
        ));
        let result = (|| {
            let file = fs::OpenOptions::new()
                .write(true)
                .create_new(true)
                .open(&temp)
                .map_err(|e| e.to_string())?;
            let mut zip = ZipWriter::new(file);
            let options = SimpleFileOptions::default()
                .compression_method(zip::CompressionMethod::Deflated)
                .unix_permissions(0o644);
            zip.start_file("mermaid-space.json", options)
                .map_err(|e| e.to_string())?;
            zip.write_all(&serde_json::to_vec_pretty(&manifest).map_err(|e| e.to_string())?)
                .map_err(|e| e.to_string())?;
            for (path, bytes) in docs {
                zip.start_file(path, options).map_err(|e| e.to_string())?;
                zip.write_all(&bytes).map_err(|e| e.to_string())?;
            }
            zip.finish()
                .map_err(|e| e.to_string())?
                .sync_all()
                .map_err(|e| e.to_string())?;
            fs::rename(&temp, destination).map_err(|e| e.to_string())
        })();
        if result.is_err() {
            let _ = fs::remove_file(temp);
        }
        result
    })
    .await
    .map_err(|e| e.to_string())?
}
#[tauri::command]
pub async fn import_space_zip(
    app: AppHandle,
    archive: String,
    parent: String,
    synced: bool,
) -> Result<crate::spaces::Space, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let (manifest, docs) = decode(fs::File::open(archive).map_err(|e| e.to_string())?)?;
        let parent = fs::canonicalize(parent).map_err(|e| e.to_string())?;
        if !parent.is_dir() {
            return Err("Choose a parent folder".into());
        }
        let stem: String = manifest
            .name
            .chars()
            .filter(|c| c.is_alphanumeric() || matches!(c, ' ' | '-' | '_'))
            .take(60)
            .collect();
        let stem = if stem.trim().is_empty() {
            "Space"
        } else {
            stem.trim()
        };
        let root = parent.join(format!(
            "{stem}-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_err(|e| e.to_string())?
                .as_nanos()
        ));
        fs::create_dir(&root).map_err(|e| e.to_string())?;
        let result = (|| {
            for (path, bytes) in docs {
                let target = root.join(path);
                fs::create_dir_all(target.parent().ok_or("Invalid path")?)
                    .map_err(|e| e.to_string())?;
                fs::write(target, bytes).map_err(|e| e.to_string())?;
            }
            fs::write(
                root.join("mermaid-space.json"),
                serde_json::to_vec_pretty(&manifest).map_err(|e| e.to_string())?,
            )
            .map_err(|e| e.to_string())?;
            crate::spaces::register_imported(&app, manifest.name, root.clone(), synced)
        })();
        if result.is_err() {
            let _ = fs::remove_dir_all(root);
        }
        result
    })
    .await
    .map_err(|e| e.to_string())?
}
#[cfg(test)]
mod tests {
    use super::*;
    fn archive(entries: &[(&str, &[u8])]) -> std::io::Cursor<Vec<u8>> {
        let mut w = ZipWriter::new(std::io::Cursor::new(vec![]));
        for (n, b) in entries {
            w.start_file(*n, SimpleFileOptions::default()).unwrap();
            w.write_all(b).unwrap();
        }
        let mut c = w.finish().unwrap();
        c.set_position(0);
        c
    }
    #[test]
    fn zip_roundtrip_and_unsafe_inputs() {
        let manifest = br#"{"format":1,"name":"Demo","documents":["documents/flow.mmd"]}"#;
        let (m, d) = decode(archive(&[
            ("mermaid-space.json", manifest),
            ("documents/flow.mmd", b"flowchart LR\nA-->B"),
        ]))
        .unwrap();
        assert_eq!(m.name, "Demo");
        assert_eq!(d.len(), 1);
        for path in [
            "../escape.mmd",
            "/escape.mmd",
            "documents/../../escape.mmd",
            "documents/./flow.mmd",
            "documents//flow.mmd",
            "documents/..\\escape.mmd",
            "documents/.env",
            "documents/code.ts",
            "C:/escape.mmd",
        ] {
            assert!(
                decode(archive(&[("mermaid-space.json", manifest), (path, b"bad")])).is_err(),
                "{path}"
            );
        }
        assert!(decode(archive(&[("mermaid-space.json", manifest)])).is_err());
        assert!(decode(archive(&[
            ("mermaid-space.json", manifest),
            ("documents/flow.mmd", b"bad\0")
        ]))
        .is_err());
    }
}
