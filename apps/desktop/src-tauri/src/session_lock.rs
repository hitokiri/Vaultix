use std::time::Duration;

use tauri::AppHandle;

pub const SESSION_LOCK_EVENT: &str = "system-session-lock";
const POLL_INTERVAL: Duration = Duration::from_secs(2);

pub fn spawn(app: AppHandle) {
    #[cfg(target_os = "linux")]
    std::thread::Builder::new()
        .name("session-lock-monitor".to_string())
        .spawn(move || linux::monitor(app))
        .expect("no se pudo iniciar el monitor de sesión");
    #[cfg(target_os = "macos")]
    std::thread::Builder::new()
        .name("session-lock-monitor".to_string())
        .spawn(move || macos::monitor(app))
        .expect("no se pudo iniciar el monitor de sesión");
    #[cfg(target_os = "windows")]
    std::thread::Builder::new()
        .name("session-lock-monitor".to_string())
        .spawn(move || windows::monitor(app))
        .expect("no se pudo iniciar el monitor de sesión");
    #[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
    let _ = app;
}

#[cfg(target_os = "linux")]
mod linux {
    use super::{POLL_INTERVAL, SESSION_LOCK_EVENT};
    use tauri::{AppHandle, Emitter};
    use zbus::blocking::{Connection, Proxy};
    use zbus::zvariant::OwnedObjectPath;

    pub fn monitor(app: AppHandle) {
        let Ok(connection) = Connection::system() else {
            return;
        };
        let Some(session_path) = discover_session(&connection) else {
            return;
        };
        let Ok(session) = Proxy::new(
            &connection,
            "org.freedesktop.login1",
            session_path.as_str(),
            "org.freedesktop.login1.Session",
        ) else {
            return;
        };
        let mut last_locked: Option<bool> = None;
        loop {
            std::thread::sleep(POLL_INTERVAL);
            let Ok(locked) = session.get_property::<bool>("LockedHint") else {
                continue;
            };
            if last_locked == Some(locked) {
                continue;
            }
            last_locked = Some(locked);
            let _ = app.emit(SESSION_LOCK_EVENT, serde_json::json!({ "locked": locked }));
        }
    }

    fn discover_session(connection: &Connection) -> Option<String> {
        let manager = Proxy::new(
            connection,
            "org.freedesktop.login1",
            "/org/freedesktop/login1",
            "org.freedesktop.login1.Manager",
        )
        .ok()?;
        let session: Result<OwnedObjectPath, _> =
            manager.call("GetSessionByPID", &std::process::id());
        if let Ok(path) = session {
            return Some(path.to_string());
        }
        session_path_from_env()
    }

    fn session_path_from_env() -> Option<String> {
        let id = std::env::var("XDG_SESSION_ID").ok()?;
        if id.is_empty() || !id.chars().all(|char| char.is_ascii_alphanumeric()) {
            return None;
        }
        Some(format!("/org/freedesktop/login1/session/{id}"))
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use std::ffi::{c_char, c_void};
    use std::sync::OnceLock;

    use tauri::{AppHandle, Emitter};

    use super::SESSION_LOCK_EVENT;

    static APP: OnceLock<AppHandle> = OnceLock::new();

    const SCREEN_LOCKED: &str = "com.apple.screenIsLocked";
    const SCREEN_UNLOCKED: &str = "com.apple.screenIsUnlocked";
    const UTF8: u32 = 0x0800_0100;
    const DELIVER_IMMEDIATELY: u32 = 1;

    #[link(name = "CoreFoundation", kind = "framework")]
    unsafe extern "C" {
        fn CFStringCreateWithCString(
            alloc: *const c_void,
            c_str: *const c_char,
            encoding: u32,
        ) -> *const c_void;
        fn CFNotificationCenterGetDistributedCenter() -> *const c_void;
        fn CFNotificationCenterAddObserver(
            center: *const c_void,
            observer: *const c_void,
            callback: Option<
                unsafe extern "C" fn(
                    *const c_void,
                    *const c_void,
                    *const c_void,
                    *const c_void,
                    *const c_void,
                ),
            >,
            name: *const c_void,
            object: *const c_void,
            behavior: u32,
        );
        fn CFRunLoopRun();
    }

    pub fn monitor(app: AppHandle) {
        let _ = APP.set(app);
        let locked = c_string(SCREEN_LOCKED);
        let unlocked = c_string(SCREEN_UNLOCKED);
        let center = unsafe { CFNotificationCenterGetDistributedCenter() };
        let locked_name =
            unsafe { CFStringCreateWithCString(std::ptr::null(), locked.as_ptr(), UTF8) };
        let unlocked_name =
            unsafe { CFStringCreateWithCString(std::ptr::null(), unlocked.as_ptr(), UTF8) };
        unsafe {
            CFNotificationCenterAddObserver(
                center,
                std::ptr::null(),
                Some(on_screen_locked),
                locked_name,
                std::ptr::null(),
                DELIVER_IMMEDIATELY,
            );
            CFNotificationCenterAddObserver(
                center,
                std::ptr::null(),
                Some(on_screen_unlocked),
                unlocked_name,
                std::ptr::null(),
                DELIVER_IMMEDIATELY,
            );
            CFRunLoopRun();
        }
    }

    unsafe extern "C" fn on_screen_locked(
        _center: *const c_void,
        _observer: *const c_void,
        _name: *const c_void,
        _object: *const c_void,
        _info: *const c_void,
    ) {
        emit(true);
    }

    unsafe extern "C" fn on_screen_unlocked(
        _center: *const c_void,
        _observer: *const c_void,
        _name: *const c_void,
        _object: *const c_void,
        _info: *const c_void,
    ) {
        emit(false);
    }

    fn emit(locked: bool) {
        if let Some(app) = APP.get() {
            let _ = app.emit(SESSION_LOCK_EVENT, serde_json::json!({ "locked": locked }));
        }
    }

    fn c_string(value: &str) -> Vec<c_char> {
        value
            .chars()
            .chain(std::iter::once('\0'))
            .map(|char| char as c_char)
            .collect()
    }
}

#[cfg(target_os = "windows")]
mod windows {
    use std::ffi::c_void;
    use std::sync::OnceLock;

    use tauri::{AppHandle, Emitter};

    use super::SESSION_LOCK_EVENT;

    static APP: OnceLock<AppHandle> = OnceLock::new();

    const WM_DESTROY: u32 = 0x0002;
    const WM_WTSSESSION_CHANGE: u32 = 0x0201;
    const WTS_SESSION_LOCK: usize = 0x7;
    const WTS_SESSION_UNLOCK: usize = 0x8;
    const NOTIFY_FOR_THIS_SESSION: u32 = 0;
    const WS_POPUP: u32 = 0x8000_0000;

    type HWND = *mut c_void;
    type HINSTANCE = *mut c_void;
    type WPARAM = usize;
    type LPARAM = isize;
    type LRESULT = isize;

    #[repr(C)]
    struct WndClassExW {
        cb_size: u32,
        style: u32,
        lpfn_wnd_proc: Option<unsafe extern "system" fn(HWND, u32, WPARAM, LPARAM) -> LRESULT>,
        cb_cls_extra: i32,
        cb_wnd_extra: i32,
        h_instance: HINSTANCE,
        h_icon: *mut c_void,
        h_cursor: *mut c_void,
        h_br_background: *mut c_void,
        lpsz_menu_name: *const u16,
        lpsz_class_name: *const u16,
        h_icon_sm: *mut c_void,
    }

    #[repr(C)]
    struct Msg {
        hwnd: HWND,
        message: u32,
        w_param: WPARAM,
        l_param: LPARAM,
        time: u32,
        pt_x: i32,
        pt_y: i32,
    }

    #[link(name = "user32")]
    unsafe extern "C" {
        fn RegisterClassExW(class: *const WndClassExW) -> u16;
        fn CreateWindowExW(
            ex_style: u32,
            class_name: *const u16,
            window_name: *const u16,
            style: u32,
            x: i32,
            y: i32,
            width: i32,
            height: i32,
            parent: HWND,
            menu: *mut c_void,
            instance: HINSTANCE,
            param: *mut c_void,
        ) -> HWND;
        fn GetMessageW(msg: *mut Msg, hwnd: HWND, min: u32, max: u32) -> i32;
        fn DispatchMessageW(msg: *const Msg) -> isize;
        fn DefWindowProcW(hwnd: HWND, msg: u32, w_param: WPARAM, l_param: LPARAM) -> LRESULT;
        fn PostQuitMessage(code: i32);
        fn GetModuleHandleW(name: *const u16) -> HINSTANCE;
    }

    #[link(name = "wtsapi32")]
    unsafe extern "C" {
        fn WTSRegisterSessionNotification(hwnd: HWND, flags: u32) -> i32;
    }

    pub fn monitor(app: AppHandle) {
        let _ = APP.set(app);
        let class_name = wide("VaultixSessionLockMonitor");
        let window_name = wide("Vaultix session lock");
        let instance = unsafe { GetModuleHandleW(std::ptr::null()) };
        let class = WndClassExW {
            cb_size: std::mem::size_of::<WndClassExW>() as u32,
            style: 0,
            lpfn_wnd_proc: Some(wnd_proc),
            cb_cls_extra: 0,
            cb_wnd_extra: 0,
            h_instance: instance,
            h_icon: std::ptr::null_mut(),
            h_cursor: std::ptr::null_mut(),
            h_br_background: std::ptr::null_mut(),
            lpsz_menu_name: std::ptr::null(),
            lpsz_class_name: class_name.as_ptr(),
            h_icon_sm: std::ptr::null_mut(),
        };
        if unsafe { RegisterClassExW(&class) } == 0 {
            return;
        }
        let hwnd = unsafe {
            CreateWindowExW(
                0,
                class_name.as_ptr(),
                window_name.as_ptr(),
                WS_POPUP,
                0,
                0,
                0,
                0,
                std::ptr::null_mut(),
                std::ptr::null_mut(),
                instance,
                std::ptr::null_mut(),
            )
        };
        if hwnd.is_null() {
            return;
        }
        unsafe { WTSRegisterSessionNotification(hwnd, NOTIFY_FOR_THIS_SESSION) };
        let mut msg = Msg {
            hwnd: std::ptr::null_mut(),
            message: 0,
            w_param: 0,
            l_param: 0,
            time: 0,
            pt_x: 0,
            pt_y: 0,
        };
        while unsafe { GetMessageW(&mut msg, std::ptr::null_mut(), 0, 0) } > 0 {
            unsafe { DispatchMessageW(&msg) };
        }
    }

    unsafe extern "system" fn wnd_proc(
        hwnd: HWND,
        msg: u32,
        w_param: WPARAM,
        l_param: LPARAM,
    ) -> LRESULT {
        match msg {
            WM_WTSSESSION_CHANGE => {
                match w_param {
                    WTS_SESSION_LOCK => emit(true),
                    WTS_SESSION_UNLOCK => emit(false),
                    _ => {}
                }
                0
            }
            WM_DESTROY => {
                unsafe { PostQuitMessage(0) };
                0
            }
            _ => unsafe { DefWindowProcW(hwnd, msg, w_param, l_param) },
        }
    }

    fn emit(locked: bool) {
        if let Some(app) = APP.get() {
            let _ = app.emit(SESSION_LOCK_EVENT, serde_json::json!({ "locked": locked }));
        }
    }

    fn wide(value: &str) -> Vec<u16> {
        value.encode_utf16().chain(std::iter::once(0)).collect()
    }
}
