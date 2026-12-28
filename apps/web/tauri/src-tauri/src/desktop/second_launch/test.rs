use super::{notify, socket_path};
use std::io::Read;
use std::os::unix::net::UnixListener;
use std::path::Path;

#[test]
fn the_socket_is_the_one_the_plugin_listens_on() {
    assert_eq!(
        socket_path("com.rox.one-dev"),
        Path::new("/tmp/com_rox_one_dev_si.sock")
    );
}

#[test]
fn a_running_app_reads_a_whole_message() {
    let folder = tempfile::tempdir().unwrap();
    let socket = folder.path().join("si.sock");
    let listener = UnixListener::bind(&socket).unwrap();

    notify(&socket).unwrap();

    let mut message = String::new();
    let (mut stream, _) = listener.accept().unwrap();
    stream.read_to_string(&mut message).unwrap();
    assert_eq!(message.split_once("\0\0"), Some(("", "")));
}

#[test]
fn a_socket_left_by_a_crash_is_not_a_running_app() {
    let folder = tempfile::tempdir().unwrap();
    let socket = folder.path().join("si.sock");
    drop(UnixListener::bind(&socket).unwrap());

    assert!(notify(&socket).is_err());
    assert!(notify(&folder.path().join("missing.sock")).is_err());
}
