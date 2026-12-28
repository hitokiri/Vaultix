//! Auto-Type (equivalente funcional a KeePassXC, v1): un hotkey global abre el
//! diálogo de selección de entrada y, tras una pausa, inyecta la secuencia
//! usuario + Tab + contraseña en la ventana enfocada.
//!
//! Inyección por plataforma: SendInput unicode en Windows, CGEvent unicode en
//! macOS y XTest en X11 (ASCII US; Wayland no está soportado).

use std::time::Duration;

pub const AUTO_TYPE_REQUEST_EVENT: &str = "auto-type-request";
pub const AUTO_TYPE_ERROR_EVENT: &str = "auto-type-error";
pub const AUTO_TYPE_SHORTCUT: &str = "CommandOrControl+Alt+A";
pub const TYPE_DELAY: Duration = Duration::from_millis(700);

/// Un paso de la secuencia de inyección.
#[derive(Debug, PartialEq)]
pub enum Step {
    Text(String),
    Tab,
}

/// Secuencia por defecto estilo KeePassXC: usuario, Tab y contraseña.
pub fn sequence(username: &str, password: &str) -> Vec<Step> {
    let mut steps = Vec::new();
    if !username.is_empty() {
        steps.push(Step::Text(username.to_string()));
        steps.push(Step::Tab);
    }
    if !password.is_empty() {
        steps.push(Step::Text(password.to_string()));
    }
    steps
}

/// Inyecta la secuencia en la ventana enfocada; bloquea hasta terminarla.
pub fn inject(steps: &[Step]) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        windows::inject(steps)
    }
    #[cfg(target_os = "macos")]
    {
        macos::inject(steps)
    }
    #[cfg(target_os = "linux")]
    {
        linux::inject(steps)
    }
    #[cfg(not(any(target_os = "windows", target_os = "macos", target_os = "linux")))]
    {
        let _ = steps;
        Err("Auto-Type no está disponible en esta plataforma".to_string())
    }
}

#[cfg(target_os = "linux")]
mod linux {
    use super::Step;
    use super::x11_keymap;
    use std::os::raw::{c_char, c_int, c_long, c_uint, c_ulong, c_void};

    const XK_SHIFT_L: c_long = 0xffe1;
    const XK_TAB: c_long = 0xff09;

    #[link(name = "X11")]
    unsafe extern "C" {
        fn XOpenDisplay(name: *const c_char) -> *mut c_void;
        fn XCloseDisplay(display: *mut c_void) -> c_int;
        fn XKeysymToKeycode(display: *mut c_void, keysym: c_long) -> c_uint;
    }

    #[link(name = "Xtst")]
    unsafe extern "C" {
        fn XTestFakeKeyEvent(
            display: *mut c_void,
            keycode: c_uint,
            is_press: c_int,
            delay: c_ulong,
        ) -> c_int;
    }

    pub fn inject(steps: &[Step]) -> Result<(), String> {
        unsafe {
            let display = XOpenDisplay(std::ptr::null());
            if display.is_null() {
                return Err("Auto-Type requiere una sesión X11 (Wayland no soportado)".to_string());
            }
            for step in steps {
                match step {
                    Step::Text(text) => {
                        for character in text.chars() {
                            press_character(display, character);
                        }
                    }
                    Step::Tab => press_key(display, XK_TAB),
                }
            }
            XCloseDisplay(display);
        }
        Ok(())
    }

    unsafe fn press_character(display: *mut c_void, character: char) {
        let Some((keysym, shift)) = x11_keymap(character) else {
            return;
        };
        unsafe {
            let keycode = XKeysymToKeycode(display, keysym as c_long);
            if keycode == 0 {
                return;
            }
            let shift_keycode = XKeysymToKeycode(display, XK_SHIFT_L);
            if shift {
                XTestFakeKeyEvent(display, shift_keycode, 1, 0);
            }
            XTestFakeKeyEvent(display, keycode, 1, 0);
            XTestFakeKeyEvent(display, keycode, 0, 0);
            if shift {
                XTestFakeKeyEvent(display, shift_keycode, 0, 0);
            }
        }
    }

    unsafe fn press_key(display: *mut c_void, keysym: c_long) {
        unsafe {
            let keycode = XKeysymToKeycode(display, keysym);
            if keycode == 0 {
                return;
            }
            XTestFakeKeyEvent(display, keycode, 1, 0);
            XTestFakeKeyEvent(display, keycode, 0, 0);
        }
    }
}

/// (keysym, requiere Shift) para caracteres ASCII US; `None` si no mapea.
pub fn x11_keymap(character: char) -> Option<(u32, bool)> {
    match character {
        'a'..='z' | '0'..='9' | ' ' => Some((character as u32, false)),
        'A'..='Z' => Some((character.to_ascii_lowercase() as u32, true)),
        '!' => Some(('1' as u32, true)),
        '"' => Some((('\'' as u32), true)),
        '#' => Some(('3' as u32, true)),
        '$' => Some(('4' as u32, true)),
        '%' => Some(('5' as u32, true)),
        '&' => Some(('7' as u32, true)),
        '\'' => Some((('\'' as u32), false)),
        '(' => Some(('9' as u32, true)),
        ')' => Some(('0' as u32, true)),
        '*' => Some(('8' as u32, true)),
        '+' => Some(('=' as u32, true)),
        ',' => Some((',' as u32, false)),
        '-' => Some(('-' as u32, false)),
        '.' => Some(('.' as u32, false)),
        '/' => Some(('/' as u32, false)),
        ':' => Some((';' as u32, true)),
        ';' => Some((';' as u32, false)),
        '<' => Some((',' as u32, true)),
        '=' => Some(('=' as u32, false)),
        '>' => Some(('.' as u32, true)),
        '?' => Some(('/' as u32, true)),
        '@' => Some(('2' as u32, true)),
        '_' => Some(('-' as u32, true)),
        '`' => Some(('`' as u32, false)),
        '~' => Some(('`' as u32, true)),
        '{' => Some(('[' as u32, true)),
        '|' => Some(('\\' as u32, true)),
        '}' => Some((']' as u32, true)),
        _ => None,
    }
}

#[cfg(target_os = "windows")]
mod windows {
    use super::Step;

    const INPUT_KEYBOARD: u32 = 1;
    const KEYEVENTF_UNICODE: u32 = 0x0004;
    const KEYEVENTF_KEYUP: u32 = 0x0002;
    const VK_TAB: u16 = 0x09;

    #[repr(C)]
    #[derive(Copy, Clone)]
    struct KeybdInput {
        w_vk: u16,
        w_scan: u16,
        dw_flags: u32,
        time: u32,
        dw_extra_info: usize,
    }

    #[repr(C)]
    union InputUnion {
        ki: KeybdInput,
    }

    #[repr(C)]
    struct Input {
        kind: u32,
        union: InputUnion,
    }

    #[link(name = "user32")]
    unsafe extern "C" {
        fn SendInput(count: u32, inputs: *const Input, size: i32) -> u32;
    }

    pub fn inject(steps: &[Step]) -> Result<(), String> {
        for step in steps {
            match step {
                Step::Text(text) => {
                    for unit in text.encode_utf16() {
                        send(unit, KEYEVENTF_UNICODE);
                        send(unit, KEYEVENTF_UNICODE | KEYEVENTF_KEYUP);
                    }
                }
                Step::Tab => {
                    send(VK_TAB, 0);
                    send(VK_TAB, KEYEVENTF_KEYUP);
                }
            }
        }
        Ok(())
    }

    unsafe fn send(vk: u16, flags: u32) {
        let input = Input {
            kind: INPUT_KEYBOARD,
            union: InputUnion {
                ki: KeybdInput {
                    w_vk: vk,
                    w_scan: 0,
                    dw_flags: flags,
                    time: 0,
                    dw_extra_info: 0,
                },
            },
        };
        unsafe { SendInput(1, &input, std::mem::size_of::<Input>() as i32) };
    }
}

#[cfg(target_os = "macos")]
mod macos {
    use super::Step;
    use std::ffi::c_void;

    const K_CG_SESSION_EVENT_TAP: u32 = 1;
    const VK_TAB: u16 = 48;

    #[link(name = "CoreGraphics", kind = "framework")]
    unsafe extern "C" {
        fn CGEventCreateKeyboardEvent(
            source: *const c_void,
            keycode: u16,
            keydown: bool,
        ) -> *const c_void;
        fn CGEventKeyboardSetUnicodeString(event: *const c_void, length: usize, string: *const u16);
        fn CGEventPost(tap: u32, event: *const c_void);
        fn CFRelease(object: *const c_void);
    }

    pub fn inject(steps: &[Step]) -> Result<(), String> {
        for step in steps {
            match step {
                Step::Text(text) => type_text(text),
                Step::Tab => press(VK_TAB),
            }
        }
        Ok(())
    }

    unsafe fn press(keycode: u16) {
        unsafe {
            let down = CGEventCreateKeyboardEvent(std::ptr::null(), keycode, true);
            CGEventPost(K_CG_SESSION_EVENT_TAP, down);
            CFRelease(down);
            let up = CGEventCreateKeyboardEvent(std::ptr::null(), keycode, false);
            CGEventPost(K_CG_SESSION_EVENT_TAP, up);
            CFRelease(up);
        }
    }

    unsafe fn type_text(text: &str) {
        let units: Vec<u16> = text.encode_utf16().collect();
        unsafe {
            let down = CGEventCreateKeyboardEvent(std::ptr::null(), 0, true);
            CGEventKeyboardSetUnicodeString(down, units.len(), units.as_ptr());
            CGEventPost(K_CG_SESSION_EVENT_TAP, down);
            CFRelease(down);
            let up = CGEventCreateKeyboardEvent(std::ptr::null(), 0, false);
            CGEventPost(K_CG_SESSION_EVENT_TAP, up);
            CFRelease(up);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn la_secuencia_incluye_usuario_tab_y_contrasena() {
        assert_eq!(
            sequence("ana", "secreto"),
            vec![
                Step::Text("ana".to_string()),
                Step::Tab,
                Step::Text("secreto".to_string()),
            ]
        );
        assert_eq!(
            sequence("", "secreto"),
            vec![Step::Text("secreto".to_string())]
        );
        assert_eq!(
            sequence("ana", ""),
            vec![Step::Text("ana".to_string()), Step::Tab]
        );
        assert!(sequence("", "").is_empty());
    }

    #[test]
    fn el_mapeo_x11_cubre_el_ascii_us() {
        assert_eq!(x11_keymap('a'), Some(('a' as u32, false)));
        assert_eq!(x11_keymap('Z'), Some(('z' as u32, true)));
        assert_eq!(x11_keymap('7'), Some(('7' as u32, false)));
        assert_eq!(x11_keymap('!'), Some(('1' as u32, true)));
        assert_eq!(x11_keymap('~'), Some(('`' as u32, true)));
        assert_eq!(x11_keymap('ñ'), None);
        assert_eq!(x11_keymap('é'), None);
    }
}
