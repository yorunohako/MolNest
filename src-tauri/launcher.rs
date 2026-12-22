#![windows_subsystem = "windows"]
use std::{env, path::PathBuf, process::Command};
#[link(name="user32")]
extern "system" {
    fn MessageBoxW(window:usize, text:*const u16, title:*const u16, flags:u32)->i32;
}
fn launch() -> std::io::Result<()> {
    let launcher = env::current_exe()?;
    let home = match env::var_os("MOLNEST_HOME") {
        Some(path) if PathBuf::from(&path).is_absolute() => PathBuf::from(path),
        Some(_) => return Err(std::io::Error::other("MOLNEST_HOME 必须是绝对路径")),
        None => launcher.parent().unwrap().to_path_buf(),
    };
    let app = home.join("MolNest.exe");
    if launcher.canonicalize()? == app.canonicalize()? {
        return Err(std::io::Error::other("启动器不能覆盖主程序"));
    }
    Command::new(&app).current_dir(&home).args(std::env::args_os().skip(1)).spawn()?;
    Ok(())
}
fn main(){
    if let Err(e) = launch() {
        let msg: Vec<_> = format!("无法启动 MolNest.exe，请检查主程序位置或 MOLNEST_HOME\n{e}\0").encode_utf16().collect();
        let title: Vec<_> = "MolNest\0".encode_utf16().collect();
        unsafe {MessageBoxW(0,msg.as_ptr(),title.as_ptr(),16);}
        std::process::exit(1);
    }
}
