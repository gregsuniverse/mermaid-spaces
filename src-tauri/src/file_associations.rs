use tauri::AppHandle;

#[derive(serde::Serialize)]
pub struct AssociationStatus {
    platform: String,
    is_default: bool,
}

#[tauri::command]
pub fn file_association_status(app: AppHandle) -> AssociationStatus {
    #[cfg(target_os = "linux")]
    let is_default = std::process::Command::new("xdg-mime")
        .args(["query", "default", "text/vnd.mermaid"])
        .output()
        .ok()
        .filter(|o| o.status.success())
        .map(|o| {
            String::from_utf8_lossy(&o.stdout).trim()
                == format!("{}.desktop", app.config().identifier)
        })
        .unwrap_or(false);
    #[cfg(not(target_os = "linux"))]
    let is_default = {
        let _ = app;
        false
    };
    AssociationStatus {
        platform: std::env::consts::OS.to_string(),
        is_default,
    }
}

#[tauri::command]
pub fn set_default_diagram_viewer(app: AppHandle) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    {
        use std::{fs, path::PathBuf, process::Command};
        let home = std::env::var_os("HOME").ok_or("Home directory unavailable")?;
        let data = std::env::var_os("XDG_DATA_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(home).join(".local/share"));
        let id = &app.config().identifier;
        let executable = std::env::var_os("APPIMAGE")
            .map(PathBuf::from)
            .filter(|p| p.is_file())
            .unwrap_or(std::env::current_exe().map_err(|e| e.to_string())?);
        let quoted = executable
            .to_string_lossy()
            .replace('\\', "\\\\")
            .replace('"', "\\\"")
            .replace('`', "\\`")
            .replace('$', "\\$");
        let applications = data.join("applications");
        let mime = data.join("mime");
        let packages = mime.join("packages");
        let icons = data.join("icons/hicolor/256x256/apps");
        for dir in [&applications, &packages, &icons] {
            fs::create_dir_all(dir).map_err(|e| e.to_string())?;
        }
        fs::write(
            packages.join("mermaid-desktop.xml"),
            include_str!("../linux/mermaid-desktop.xml"),
        )
        .map_err(|e| e.to_string())?;
        fs::write(
            icons.join(format!("{id}.png")),
            include_bytes!("../icons/128x128@2x.png"),
        )
        .map_err(|e| e.to_string())?;
        let desktop = format!("{id}.desktop");
        fs::write(applications.join(&desktop), format!("[Desktop Entry]\nType=Application\nName=Mermaid Spaces\nComment=Edit and view Mermaid diagrams\nExec=\"{quoted}\" %f\nIcon={id}\nStartupWMClass={id}\nTerminal=false\nCategories=Graphics;\nMimeType=text/vnd.mermaid;\n")).map_err(|e| e.to_string())?;
        for (program, args) in [
            (
                "update-mime-database",
                vec![mime.to_string_lossy().into_owned()],
            ),
            (
                "update-desktop-database",
                vec![applications.to_string_lossy().into_owned()],
            ),
            (
                "xdg-mime",
                vec!["default".into(), desktop, "text/vnd.mermaid".into()],
            ),
        ] {
            let output = Command::new(program)
                .args(args)
                .output()
                .map_err(|e| format!("{program}: {e}"))?;
            if !output.status.success() {
                return Err(format!(
                    "{program}: {}",
                    String::from_utf8_lossy(&output.stderr)
                ));
            }
        }
        if !file_association_status(app).is_default {
            return Err("The desktop did not confirm the new default. Choose the app using Open With in your file manager.".into());
        }
        Ok(())
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = app;
        Err(
            "Choose the default application using your operating system's Open With settings."
                .into(),
        )
    }
}
