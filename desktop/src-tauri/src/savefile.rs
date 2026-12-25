//! 把畫面給的文字存到「下載」資料夾（備份），存好後在檔案總管標出來。

use std::fs::OpenOptions;
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager};

/// 只收單純的檔名，不能帶路徑
fn is_plain(name: &str) -> bool {
    !name.is_empty() && name.ends_with(".json") && name.chars().all(|c| c.is_ascii_alphanumeric() || "-_.".contains(c)) && !name.starts_with('.')
}

/// 寫成新檔；已經有同名的就加上 (2)、(3)…，不蓋掉以前的
fn write_new(dir: &Path, name: &str, text: &str) -> std::io::Result<PathBuf> {
    let (stem, ext) = name.rsplit_once('.').unwrap_or((name, ""));
    for n in 1..1000 {
        let path = dir.join(if n == 1 { name.to_string() } else { format!("{stem} ({n}).{ext}") });
        match OpenOptions::new().write(true).create_new(true).open(&path) {
            Ok(mut file) => {
                file.write_all(text.as_bytes())?;
                return Ok(path);
            }
            Err(e) if e.kind() == ErrorKind::AlreadyExists => continue,
            Err(e) => return Err(e),
        }
    }
    Err(ErrorKind::AlreadyExists.into())
}

#[tauri::command]
pub async fn save_file(app: AppHandle, name: String, text: String) -> Result<(), String> {
    if !is_plain(&name) {
        return Err("invalid file name".into());
    }
    let dir = app.path().download_dir().map_err(|e| e.to_string())?;
    let path = write_new(&dir, &name, &text).map_err(|e| e.to_string())?;
    // 檔案已經存好了，打不開檔案總管也沒關係
    let _ = tauri_plugin_opener::reveal_item_in_dir(path);
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_plain_names() {
        assert!(is_plain("deskdo-2026-12-25.json"));
        for bad in ["", ".json", "../x.json", "a/b.json", "C:\\x.json", "x.exe", "x.json:evil.json"] {
            assert!(!is_plain(bad), "{bad}");
        }
    }

    #[test]
    fn keeps_older_files() {
        let dir = std::env::temp_dir().join(format!("deskdo-save-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let a = write_new(&dir, "x.json", "1").unwrap();
        let b = write_new(&dir, "x.json", "2").unwrap();
        assert_eq!(std::fs::read_to_string(&a).unwrap(), "1");
        assert_eq!(std::fs::read_to_string(&b).unwrap(), "2");
        assert_eq!(b.file_name().unwrap(), "x (2).json");
        std::fs::remove_dir_all(&dir).unwrap();
    }
}
