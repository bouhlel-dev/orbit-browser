fn main() {
    // On Windows GNU targets, napi-build expects a libnode import library in the
    // search path. When it's not present (common in local dev), skip the setup so
    // `cargo check` remains usable. Actual `napi build`/release builds provide it.
    let target = std::env::var("TARGET").unwrap_or_default();
    let missing_gnu_node_lib =
        target.contains("windows-gnu") && std::env::var_os("LIBNODE_PATH").is_none() && !node_lib_in_path();
    if missing_gnu_node_lib {
        println!("cargo:warning=libnode not found; skipping napi_build setup (check-only mode).");
        return;
    }
    napi_build::setup();
}

fn node_lib_in_path() -> bool {
    let Some(path) = std::env::var_os("PATH") else {
        return false;
    };
    for dir in std::env::split_paths(&path) {
        if dir.join("libnode.dll").exists() || dir.join("libnode.a").exists() || dir.join("node.lib").exists() {
            return true;
        }
    }
    false
}
