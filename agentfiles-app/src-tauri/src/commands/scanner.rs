use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::UNIX_EPOCH;

const IGNORED_FILES: [&str; 6] = [
    "readme.md",
    "license",
    "license.md",
    "changelog.md",
    ".ds_store",
    "thumbs.db",
];

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanTarget {
    pub tool_id: String,
    pub base_dir: String,
    #[serde(rename = "type")]
    pub item_type: String,
    pub pattern: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScannedSkillFile {
    pub tool_id: String,
    #[serde(rename = "type")]
    pub item_type: String,
    pub pattern: String,
    pub file_path: String,
    pub real_path: String,
    pub dir_path: String,
    pub content: String,
    pub last_modified: u64,
    pub file_size: u64,
}

#[tauri::command]
pub fn scan_skills(targets: Vec<ScanTarget>) -> Vec<ScannedSkillFile> {
    targets
        .iter()
        .flat_map(scan_target)
        .collect::<Vec<ScannedSkillFile>>()
}

fn scan_target(target: &ScanTarget) -> Vec<ScannedSkillFile> {
    match target.pattern.as_str() {
        "directory-with-skillmd" => scan_directory_with_skill_md(target),
        "flat-md" => scan_flat_md(target),
        "mdc" => scan_mdc(target),
        _ => Vec::new(),
    }
}

fn scan_directory_with_skill_md(target: &ScanTarget) -> Vec<ScannedSkillFile> {
    let base_dir = Path::new(&target.base_dir);
    let Ok(entries) = fs::read_dir(base_dir) else {
        return Vec::new();
    };

    entries
        .filter_map(Result::ok)
        .filter_map(|entry| {
            if !is_dirish(entry.path().as_path()) {
                return None;
            }

            let skill_file = entry.path().join("SKILL.md");
            create_scanned_file(skill_file, target)
        })
        .collect()
}

fn scan_flat_md(target: &ScanTarget) -> Vec<ScannedSkillFile> {
    let base_dir = Path::new(&target.base_dir);
    let Ok(entries) = fs::read_dir(base_dir) else {
        return Vec::new();
    };

    let mut results = Vec::new();
    for entry in entries.filter_map(Result::ok) {
        let path = entry.path();
        if is_dirish(path.as_path()) {
            let skill_file = path.join("SKILL.md");
            if let Some(item) = create_scanned_file(skill_file, target) {
                results.push(item);
                continue;
            }

            if let Some(preferred) = find_preferred_markdown_file(path.as_path(), &entry.file_name()) {
                if let Some(item) = create_scanned_file(preferred, target) {
                    results.push(item);
                }
            }
            continue;
        }

        if !matches_markdown_file(path.as_path(), false) {
            continue;
        }

        if let Some(item) = create_scanned_file(path, target) {
            results.push(item);
        }
    }

    results
}

fn scan_mdc(target: &ScanTarget) -> Vec<ScannedSkillFile> {
    let base_dir = Path::new(&target.base_dir);
    let Ok(entries) = fs::read_dir(base_dir) else {
        return Vec::new();
    };

    entries
        .filter_map(Result::ok)
        .filter_map(|entry| {
            let path = entry.path();
            if path.is_dir() {
                return None;
            }

            let extension = path.extension()?.to_string_lossy().to_ascii_lowercase();
            if extension != "md" && extension != "mdc" {
                return None;
            }

            create_scanned_file(path, target)
        })
        .collect()
}

fn create_scanned_file(path: PathBuf, target: &ScanTarget) -> Option<ScannedSkillFile> {
    let metadata = fs::metadata(&path).ok()?;
    if !metadata.is_file() {
        return None;
    }

    let content = fs::read_to_string(&path).ok()?;
    let file_path = normalize_path(&path);
    let real_path = fs::canonicalize(&path)
        .map(|resolved| normalize_path(&resolved))
        .unwrap_or_else(|_| file_path.clone());
    let dir_path = path
        .parent()
        .map(normalize_path)
        .unwrap_or_else(|| file_path.clone());
    let last_modified = metadata
        .modified()
        .ok()
        .and_then(|time| time.duration_since(UNIX_EPOCH).ok())
        .map(|duration| duration.as_millis() as u64)
        .unwrap_or(0);

    Some(ScannedSkillFile {
        tool_id: target.tool_id.clone(),
        item_type: target.item_type.clone(),
        pattern: target.pattern.clone(),
        file_path,
        real_path,
        dir_path,
        content,
        last_modified,
        file_size: metadata.len(),
    })
}

fn normalize_path(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "/")
}

fn is_dirish(path: &Path) -> bool {
    fs::metadata(path).map(|metadata| metadata.is_dir()).unwrap_or(false)
}

fn matches_markdown_file(path: &Path, allow_mdc: bool) -> bool {
    if !path.is_file() {
        return false;
    }

    let Some(file_name) = path.file_name().map(|value| value.to_string_lossy().to_ascii_lowercase()) else {
        return false;
    };

    if IGNORED_FILES.contains(&file_name.as_str()) {
        return false;
    }

    let Some(extension) = path.extension().map(|value| value.to_string_lossy().to_ascii_lowercase()) else {
        return false;
    };

    extension == "md" || (allow_mdc && extension == "mdc")
}

fn find_preferred_markdown_file(dir: &Path, entry_name: &std::ffi::OsString) -> Option<PathBuf> {
    let preferred_name = entry_name.to_string_lossy().to_ascii_lowercase();
    let mut candidates = fs::read_dir(dir)
        .ok()?
        .filter_map(Result::ok)
        .map(|entry| entry.path())
        .filter(|path| matches_markdown_file(path, false))
        .collect::<Vec<PathBuf>>();

    candidates.sort();
    candidates
        .iter()
        .find(|path| {
            path.file_stem()
                .map(|stem| stem.to_string_lossy().to_ascii_lowercase() == preferred_name)
                .unwrap_or(false)
        })
        .cloned()
        .or_else(|| candidates.into_iter().next())
}

#[cfg(test)]
mod tests {
    use super::{scan_target, ScanTarget};
    use std::fs;
    use std::path::{Path, PathBuf};
    use std::time::{SystemTime, UNIX_EPOCH};

    struct TestDir {
        path: PathBuf,
    }

    impl TestDir {
        fn new(name: &str) -> Self {
            let millis = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .expect("current time should be after unix epoch")
                .as_millis();
            let path = std::env::temp_dir().join(format!("agentfiles-{name}-{millis}"));
            fs::create_dir_all(&path).expect("should create temp test dir");
            Self { path }
        }
    }

    impl Drop for TestDir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.path);
        }
    }

    fn write_file(path: &Path, contents: &str) {
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).expect("should create parent dir");
        }
        fs::write(path, contents).expect("should write test file");
    }

    fn target(base_dir: &Path, pattern: &str) -> ScanTarget {
        ScanTarget {
            tool_id: "claude-code".into(),
            base_dir: base_dir.to_string_lossy().into_owned(),
            item_type: "skill".into(),
            pattern: pattern.into(),
        }
    }

    #[test]
    fn scans_directory_with_skill_md_from_immediate_children() {
        let temp = TestDir::new("directory-with-skillmd");
        write_file(&temp.path.join("alpha").join("SKILL.md"), "# Alpha");
        write_file(&temp.path.join("README.md"), "# Ignore");

        let results = scan_target(&target(&temp.path, "directory-with-skillmd"));

        assert_eq!(results.len(), 1);
        assert!(results[0].file_path.ends_with("/alpha/SKILL.md"));
    }

    #[test]
    fn scans_flat_markdown_and_prefers_matching_directory_filename() {
        let temp = TestDir::new("flat-md");
        write_file(&temp.path.join("release-notes.md"), "# Release Notes");
        write_file(&temp.path.join("beta").join("README.md"), "# Ignore");
        write_file(&temp.path.join("beta").join("beta.md"), "# Preferred");
        write_file(&temp.path.join("beta").join("other.md"), "# Other");

        let mut results = scan_target(&target(&temp.path, "flat-md"));
        results.sort_by(|left, right| left.file_path.cmp(&right.file_path));

        assert_eq!(results.len(), 2);
        assert!(results[0].file_path.ends_with("/beta/beta.md"));
        assert!(results[1].file_path.ends_with("/release-notes.md"));
    }

    #[test]
    fn scans_mdc_files_without_descending_into_directories() {
        let temp = TestDir::new("mdc");
        write_file(&temp.path.join("policy.mdc"), "# Policy");
        write_file(&temp.path.join("notes.md"), "# Notes");
        write_file(&temp.path.join("nested").join("ignored.mdc"), "# Nested");

        let mut results = scan_target(&target(&temp.path, "mdc"));
        results.sort_by(|left, right| left.file_path.cmp(&right.file_path));

        assert_eq!(results.len(), 2);
        assert!(results[0].file_path.ends_with("/notes.md"));
        assert!(results[1].file_path.ends_with("/policy.mdc"));
    }
}
