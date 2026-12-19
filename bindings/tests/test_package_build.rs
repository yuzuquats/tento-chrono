//! Compile the real build script's private checks as a Cargo test target.
//! Cargo compiles build.rs separately to generate the package.
#[allow(dead_code)]
#[path = "../build.rs"]
mod build_script;
