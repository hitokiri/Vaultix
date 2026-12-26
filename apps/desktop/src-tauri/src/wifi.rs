use std::process::Command;

use serde::Serialize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum WifiStatus {
    Connected,
    AlreadyConfigured,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WifiConnectResult {
    pub status: WifiStatus,
    pub message: String,
}

pub fn connect(ssid: &str, password: &str, security: &str) -> Result<WifiConnectResult, String> {
    let ssid = ssid.trim();
    if ssid.is_empty() {
        return Err("la red Wi-Fi necesita un SSID".to_string());
    }
    let open = security == "Abierta";
    if !open && password.is_empty() {
        return Err(format!(
            "la red «{ssid}» está protegida pero la entrada no tiene contraseña"
        ));
    }
    connect_platform(ssid, if open { "" } else { password }, security)
}

fn run(program: &str, args: &[&str]) -> Result<String, String> {
    let output = Command::new(program)
        .args(args)
        .output()
        .map_err(|error| format!("no se pudo ejecutar «{program}»: {error}"))?;
    if output.status.success() {
        Ok(String::from_utf8_lossy(&output.stdout).into_owned())
    } else {
        let stderr = String::from_utf8_lossy(&output.stderr).trim().to_string();
        if stderr.is_empty() {
            Err(format!("«{program}» falló sin mensaje de error"))
        } else {
            Err(stderr)
        }
    }
}

fn network_exists(existing: &[String], ssid: &str) -> bool {
    existing.iter().any(|name| name == ssid)
}

fn unescape_nmcli(value: &str) -> String {
    let mut result = String::with_capacity(value.len());
    let mut chars = value.chars();
    while let Some(ch) = chars.next() {
        if ch == '\\' {
            if let Some(escaped) = chars.next() {
                result.push(escaped);
            }
        } else {
            result.push(ch);
        }
    }
    result
}

#[cfg(any(test, target_os = "linux"))]
pub fn parse_nmcli_connections(output: &str) -> Vec<String> {
    output
        .lines()
        .filter_map(|line| {
            let (kind, name) = line.split_once(':')?;
            if kind.trim() != "802-11-wireless" {
                return None;
            }
            let name = unescape_nmcli(name);
            if name.is_empty() { None } else { Some(name) }
        })
        .collect()
}

#[cfg(any(test, target_os = "macos"))]
pub fn parse_hardware_ports(output: &str) -> Option<String> {
    let mut hardware: Option<String> = None;
    for line in output.lines() {
        let line = line.trim();
        if let Some(rest) = line.strip_prefix("Hardware Port:") {
            hardware = Some(rest.trim().to_string());
        } else if let Some(rest) = line.strip_prefix("Device:") {
            if matches!(hardware.as_deref(), Some("Wi-Fi") | Some("AirPort")) {
                return Some(rest.trim().to_string());
            }
            hardware = None;
        }
    }
    None
}

#[cfg(any(test, target_os = "macos"))]
pub fn parse_preferred_networks(output: &str) -> Vec<String> {
    output
        .lines()
        .skip(1)
        .map(str::trim)
        .filter(|line| !line.is_empty())
        .map(|line| line.trim_matches('"').to_string())
        .collect()
}

#[cfg(any(test, target_os = "windows"))]
pub fn parse_netsh_profiles(output: &str) -> Vec<String> {
    output
        .lines()
        .filter_map(|line| {
            let lower = line.to_lowercase();
            if !(lower.contains("profile") || lower.contains("perfil")) {
                return None;
            }
            let (_, name) = line.split_once(':')?;
            let name = name.trim();
            if name.is_empty() {
                None
            } else {
                Some(name.to_string())
            }
        })
        .collect()
}

#[cfg(any(test, target_os = "windows"))]
fn xml_escape(value: &str) -> String {
    let mut result = String::with_capacity(value.len());
    for ch in value.chars() {
        match ch {
            '&' => result.push_str("&amp;"),
            '<' => result.push_str("&lt;"),
            '>' => result.push_str("&gt;"),
            '"' => result.push_str("&quot;"),
            '\'' => result.push_str("&apos;"),
            other => result.push(other),
        }
    }
    result
}

#[cfg(any(test, target_os = "windows"))]
fn ssid_hex(ssid: &str) -> String {
    ssid.chars().map(|ch| format!("{:X}", ch as u32)).collect()
}

#[cfg(any(test, target_os = "windows"))]
pub fn build_windows_profile_xml(
    ssid: &str,
    password: &str,
    security: &str,
) -> Result<String, String> {
    let (authentication, encryption) = match security {
        "Abierta" => ("open", "none"),
        "WPA2" => ("WPA2PSK", "AES"),
        "WPA" => ("WPA", "TKIP"),
        _ => return Err(
            "Windows no admite la creación automática de perfiles WPA3; agregá la red manualmente"
                .to_string(),
        ),
    };
    let shared_key = if security == "Abierta" {
        String::new()
    } else {
        format!(
            "            <sharedKey>\n                <keyType>passPhrase</keyType>\n                <protected>false</protected>\n                <keyMaterial>{}</keyMaterial>\n            </sharedKey>\n",
            xml_escape(password)
        )
    };
    Ok(format!(
        r#"<?xml version="1.0"?>
<WLANProfile xmlns="http://www.microsoft.com/networking/WLAN/profile/v1">
    <name>{ssid}</name>
    <SSIDConfig>
        <SSID>
            <hex>{hex}</hex>
            <name>{ssid}</name>
        </SSID>
    </SSIDConfig>
    <connectionType>ESS</connectionType>
    <connectionMode>auto</connectionMode>
    <MSM>
        <security>
            <authEncryption>
                <authentication>{authentication}</authentication>
                <encryption>{encryption}</encryption>
                <useOneX>false</useOneX>
            </authEncryption>
{shared_key}        </security>
    </MSM>
</WLANProfile>
"#,
        ssid = xml_escape(ssid),
        hex = ssid_hex(ssid),
        authentication = authentication,
        encryption = encryption,
        shared_key = shared_key,
    ))
}

#[cfg(target_os = "linux")]
fn connect_platform(
    ssid: &str,
    password: &str,
    _security: &str,
) -> Result<WifiConnectResult, String> {
    let existing = parse_nmcli_connections(&run(
        "nmcli",
        &["-t", "-f", "TYPE,NAME", "connection", "show"],
    )?);
    if network_exists(&existing, ssid) {
        return Ok(WifiConnectResult {
            status: WifiStatus::AlreadyConfigured,
            message: format!("la red «{ssid}» ya está configurada en este equipo"),
        });
    }
    let mut args: Vec<&str> = vec!["device", "wifi", "connect", ssid];
    if !password.is_empty() {
        args.push("password");
        args.push(password);
    }
    run("nmcli", &args)?;
    Ok(WifiConnectResult {
        status: WifiStatus::Connected,
        message: format!("conectado a «{ssid}»"),
    })
}

#[cfg(target_os = "macos")]
fn connect_platform(
    ssid: &str,
    password: &str,
    _security: &str,
) -> Result<WifiConnectResult, String> {
    let ports = run("networksetup", &["-listallhardwareports"])?;
    let device = parse_hardware_ports(&ports)
        .ok_or_else(|| "no se encontró la interfaz Wi-Fi de este equipo".to_string())?;
    let preferred = parse_preferred_networks(&run(
        "networksetup",
        &["-listpreferredwirelessnetworks", &device],
    )?);
    if network_exists(&preferred, ssid) {
        return Ok(WifiConnectResult {
            status: WifiStatus::AlreadyConfigured,
            message: format!("la red «{ssid}» ya está configurada en este equipo"),
        });
    }
    let mut args: Vec<&str> = vec!["-setairportnetwork", &device, ssid];
    if !password.is_empty() {
        args.push(password);
    }
    run("networksetup", &args)?;
    Ok(WifiConnectResult {
        status: WifiStatus::Connected,
        message: format!("conectado a «{ssid}»"),
    })
}

#[cfg(target_os = "windows")]
fn connect_platform(
    ssid: &str,
    password: &str,
    security: &str,
) -> Result<WifiConnectResult, String> {
    let existing = parse_netsh_profiles(&run("netsh", &["wlan", "show", "profiles"])?);
    if network_exists(&existing, ssid) {
        return Ok(WifiConnectResult {
            status: WifiStatus::AlreadyConfigured,
            message: format!("la red «{ssid}» ya está configurada en este equipo"),
        });
    }
    let xml = build_windows_profile_xml(ssid, password, security)?;
    let safe_name: String = ssid
        .chars()
        .filter(|ch| ch.is_ascii_alphanumeric() || *ch == '-' || *ch == '_')
        .collect();
    let safe_name = if safe_name.is_empty() {
        "red"
    } else {
        &safe_name
    };
    let temp = std::env::temp_dir().join(format!("vaultix-{safe_name}.xml"));
    std::fs::write(&temp, &xml)
        .map_err(|error| format!("no se pudo escribir el perfil temporal: {error}"))?;
    let path_arg = format!("filename=\"{}\"", temp.display());
    let name_arg = format!("name=\"{ssid}\"");
    let result = run("netsh", &["wlan", "add", "profile", &path_arg, "user=all"])
        .and_then(|_| run("netsh", &["wlan", "connect", &name_arg]));
    let _ = std::fs::remove_file(&temp);
    result?;
    Ok(WifiConnectResult {
        status: WifiStatus::Connected,
        message: format!("conectado a «{ssid}»"),
    })
}

#[cfg(not(any(target_os = "linux", target_os = "macos", target_os = "windows")))]
fn connect_platform(
    _ssid: &str,
    _password: &str,
    _security: &str,
) -> Result<WifiConnectResult, String> {
    Err("la configuración automática de Wi-Fi no está disponible en esta plataforma".to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rechaza_ssid_vacio_y_red_protegida_sin_contrasena() {
        assert!(connect("", "x", "WPA2").is_err());
        assert!(connect("MiRed", "", "WPA2").is_err());
    }

    #[test]
    fn parsea_solo_conexiones_inalambricas_de_nmcli() {
        let output =
            "802-11-wireless:HomeWifi\n802-11-wireless:Otro\\:Red\nethernet: cable-0\nvpn:隧道\n";
        assert_eq!(
            parse_nmcli_connections(output),
            vec!["HomeWifi".to_string(), "Otro:Red".to_string()]
        );
    }

    #[test]
    fn ignora_nombres_vacios_de_nmcli() {
        assert!(parse_nmcli_connections("802-11-wireless:\n").is_empty());
    }

    #[test]
    fn encuentra_la_interfaz_wifi_en_puertos_de_hardward() {
        let output = "Hardware Port: Ethernet\nDevice: en0\n\nHardware Port: Wi-Fi\nDevice: en1\n\nHardware Port: Bluetooth PAN\nDevice: en2\n";
        assert_eq!(parse_hardware_ports(output), Some("en1".to_string()));
        assert_eq!(
            parse_hardware_ports("Hardware Port: Ethernet\nDevice: en0\n"),
            None
        );
    }

    #[test]
    fn parsea_redes_preferidas_de_macos() {
        let output = "Preferred networks on en1:\n\tHomeWifi\n\t\"Cafe Con\"\n\n";
        assert_eq!(
            parse_preferred_networks(output),
            vec!["HomeWifi".to_string(), "Cafe Con".to_string()]
        );
    }

    #[test]
    fn parsea_perfiles_de_netsh() {
        let output = "Perfiles de la interfaz:\n\n    Todos los perfiles de usuario :\n    ----------------------------------------\n    Todos los perfiles de usuario : Oficina\n    Todos los perfiles de usuario : Casa\n";
        assert_eq!(
            parse_netsh_profiles(output),
            vec!["Oficina".to_string(), "Casa".to_string()]
        );
    }

    #[test]
    fn construye_perfil_wpa2_de_windows_con_material_escapado() {
        let xml = build_windows_profile_xml("Red&A", "p&ss\"w", "WPA2").expect("perfil");
        assert!(xml.contains("<name>Red&amp;A</name>"));
        assert!(xml.contains("<keyMaterial>p&amp;ss&quot;w</keyMaterial>"));
        assert!(xml.contains("<authentication>WPA2PSK</authentication>"));
        assert!(xml.contains("<hex>5265642641</hex>"));
        assert!(xml.contains("<MSM>"));
    }

    #[test]
    fn construye_perfil_abierto_de_windows_sin_llave_compartida() {
        let xml = build_windows_profile_xml("Libre", "", "Abierta").expect("perfil");
        assert!(xml.contains("<authentication>open</authentication>"));
        assert!(!xml.contains("sharedKey"));
    }

    #[test]
    fn rechaza_perfiles_wpa3_de_windows() {
        assert!(build_windows_profile_xml("Red", "x", "WPA3").is_err());
    }

    #[test]
    fn detecta_redes_existentes_por_nombre_exacto() {
        let existing = vec!["Home".to_string(), "Casa".to_string()];
        assert!(network_exists(&existing, "Home"));
        assert!(!network_exists(&existing, "home"));
        assert!(!network_exists(&existing, "Hos"));
    }

    #[test]
    fn codifica_el_ssid_en_hexadecimal() {
        assert_eq!(ssid_hex("AB"), "4142");
        assert_eq!(ssid_hex("ñ"), "F1");
    }
}
