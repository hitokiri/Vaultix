// Mock del IPC de Tauri para las pruebas E2E en navegador puro (Playwright).
// Se inyecta con page.addInitScript antes de que cargue la app: instala
// window.__TAURI_INTERNALS__ (invoke + transformCallback + metadata) y una
// bóveda KDBX ficticia en memoria para ejercitar todos los flujos de UI.
(function installMockIpc() {
  const callbacks = new Map();
  const listeners = new Map();
  let callbackSeq = 1;
  let listenSeq = 1;
  const calls = [];
  const keychain = new Map();

  const mock = {
    calls,
    keychain,
    dialogPath: "/tmp/vaultix-e2e.kdbx",
    state: {
      autostart: false,
      closeMinimize: false,
      minimized: false,
      vaultPath: null,
      groups: [],
      entries: [],
      recycleId: null,
    },
  };
  window.__MOCK__ = mock;

  function uuid() {
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
      const rnd = (Math.random() * 16) | 0;
      return (char === "x" ? rnd : (rnd & 0x3) | 0x8).toString(16);
    });
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function isoDaysFromNow(days) {
    return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
  }

  function seedVault() {
    const workGroup = { id: uuid(), name: "Trabajo", parent: null };
    mock.state.groups = [workGroup];
    mock.state.recycleId = null;
    mock.state.entries = [
      {
        id: uuid(),
        groupId: null,
        title: "Login exemplo",
        tags: ["trabajo"],
        favorite: false,
        templateId: "login",
        updatedAt: nowIso(),
        fields: [
          { key: "username", value: "hiko@example.com", protected: false },
          { key: "password", value: "s3cr3t-pass", protected: true },
          { key: "url", value: "https://example.com", protected: false },
          { key: "notes", value: "Notas de prueba", protected: false },
        ],
      },
      {
        id: uuid(),
        groupId: workGroup.id,
        title: "Servidor rho",
        tags: [],
        favorite: true,
        templateId: "login",
        updatedAt: nowIso(),
        fields: [
          { key: "username", value: "rho", protected: false },
          { key: "password", value: "rho-pass", protected: true },
          { key: "expiresAt", value: isoDaysFromNow(2), protected: false },
        ],
      },
    ];
  }

  function entryById(id) {
    return mock.state.entries.find((entry) => entry.id === id) ?? null;
  }

  function recycleCount() {
    if (!mock.state.recycleId) return 0;
    return mock.state.entries.filter((entry) => entry.groupId === mock.state.recycleId).length;
  }

  function dispatch(cmd, args) {
    switch (cmd) {
      case "vault_open":
      case "vault_create": {
        mock.state.vaultPath = args.path ?? null;
        seedVault();
        return {
          name: "vaultix-e2e",
          path: args.path ?? "/tmp/vaultix-e2e.kdbx",
          entryCount: mock.state.entries.length,
        };
      }
      case "vault_close":
        mock.state.vaultPath = null;
        return null;
      case "vault_reload":
        return { name: "vaultix-e2e", path: mock.state.vaultPath, entryCount: mock.state.entries.length };
      case "vault_save":
        return null;
      case "vault_kdf_info":
        return { algorithm: "Argon2id", iterations: 600000, memoryBytes: 67108864, parallelism: 2 };
      case "vault_transform_kdf":
        return { algorithm: "Argon2id", iterations: args.iterations ?? 600000, memoryBytes: args.memoryBytes ?? 67108864, parallelism: args.parallelism ?? 2 };
      case "entries_list":
        return mock.state.entries;
      case "entry_create": {
        const created = {
          id: uuid(),
          groupId: args.entry.group ?? null,
          title: args.entry.title,
          tags: args.entry.tags ?? [],
          favorite: Boolean(args.entry.favorite),
          templateId: args.entry.templateId,
          updatedAt: nowIso(),
          fields: args.entry.fields ?? [],
        };
        mock.state.entries.push(created);
        return created;
      }
      case "entries_update_tag": {
        let count = 0;
        for (const entry of mock.state.entries) {
          if (entry.tags.includes(args.tag)) {
            entry.tags = entry.tags.filter((name) => name !== args.tag);
            if (args.replacement) entry.tags.push(args.replacement);
            count += 1;
          }
        }
        return count;
      }
      case "entry_update": {
        const entry = entryById(args.id);
        if (!entry) return null;
        entry.title = args.entry.title;
        entry.tags = args.entry.tags ?? entry.tags;
        entry.favorite = Boolean(args.entry.favorite);
        entry.templateId = args.entry.templateId;
        entry.groupId = args.entry.group ?? entry.groupId;
        entry.fields = args.entry.fields ?? entry.fields;
        entry.updatedAt = nowIso();
        return entry;
      }
      case "entry_delete": {
        const entry = entryById(args.id);
        if (!entry) return null;
        if (args.permanent) {
          mock.state.entries = mock.state.entries.filter((item) => item.id !== args.id);
          return null;
        }
        if (!mock.state.recycleId) {
          mock.state.recycleId = uuid();
          mock.state.groups.push({ id: mock.state.recycleId, name: "Recycle bin", parent: null });
        }
        entry.groupId = mock.state.recycleId;
        return null;
      }
      case "entry_restore": {
        const entry = entryById(args.id);
        if (entry) entry.groupId = args.group ?? null;
        return null;
      }
      case "recyclebin_empty":
        mock.state.entries = mock.state.entries.filter(
          (entry) => entry.groupId !== mock.state.recycleId,
        );
        return null;
      case "recyclebin_info":
        return {
          enabled: true,
          id: mock.state.recycleId,
          name: mock.state.recycleId ? "Recycle bin" : null,
          count: recycleCount(),
        };
      case "groups_list":
        return mock.state.groups.filter((group) => group.id !== mock.state.recycleId);
      case "group_create": {
        const created = { id: uuid(), name: args.name, parent: args.parent ?? null };
        mock.state.groups.push(created);
        return created;
      }
      case "group_rename": {
        const group = mock.state.groups.find((item) => item.id === args.id);
        if (group) group.name = args.name;
        return null;
      }
      case "group_delete": {
        mock.state.groups = mock.state.groups.filter((item) => item.id !== args.id);
        mock.state.entries = mock.state.entries.filter((entry) => entry.groupId !== args.id);
        return null;
      }
      case "group_clone": {
        const base = mock.state.groups.find((item) => item.id === args.id);
        if (base) mock.state.groups.push({ id: uuid(), name: base.name + " (copia)", parent: base.parent });
        return null;
      }
      case "recent_list":
        return [
          {
            path: "/tmp/vaultix-e2e.kdbx",
            name: "vaultix-e2e.kdbx",
            openedAt: nowIso(),
            sizeBytes: 4096,
            modifiedAt: nowIso(),
            exists: true,
          },
        ];
      case "file_trash":
        return null;
      case "backup_settings_get":
        return { enabled: false, directory: "/tmp/vaultix-backups", maxBackups: 5, nameFormat: "vaultix-{timestamp}.kdbx" };
      case "backup_settings_set":
        return args.settings ?? null;
      case "custom_templates_list":
        return [];
      case "custom_templates_save":
        return null;
      case "keychain_available":
        return true;
      case "keychain_store":
        keychain.set(args.path, args.password);
        return null;
      case "keychain_read":
        return keychain.get(args.path) ?? null;
      case "keychain_delete":
        keychain.delete(args.path);
        return null;
      case "passkey_list":
        return [];
      case "passkey_unlock_start":
        return "https://example.invalid/passkey";
      case "passkey_diagnose_start":
        return "https://example.invalid/diagnose";
      case "ssh_agent_status":
        return { running: false, socket: "" };
      case "ssh_agent_start":
        return { running: true, socket: "/tmp/ssh-agent.sock" };
      case "ssh_agent_stop":
        return null;
      case "tray_active":
        return true;
      case "tray_set_enabled":
      case "tray_set_menu":
        return null;
      case "window_set_close_behavior":
        mock.state.closeMinimize = Boolean(args.minimize);
        return null;
      case "plugin:event|listen": {
        if (!listeners.has(args.event)) listeners.set(args.event, new Map());
        listeners.get(args.event).set(String(args.handler), true);
        return listenSeq++;
      }
      case "plugin:event|unlisten": {
        listeners.get(args.event)?.delete(String(args.eventId));
        return null;
      }
      case "plugin:window|is_minimized":
        return mock.state.minimized;
      case "plugin:autostart|is_enabled":
        return mock.state.autostart;
      case "plugin:autostart|enable":
        mock.state.autostart = true;
        return null;
      case "plugin:autostart|disable":
        mock.state.autostart = false;
        return null;
      case "plugin:dialog|open":
      case "plugin:dialog|save":
        return mock.dialogPath;
      case "plugin:dialog|confirm":
        return false;
      case "plugin:updater|check":
        return null;
      default:
        return null;
    }
  }

  async function invoke(cmd, args = {}) {
    calls.push({ cmd, args });
    return dispatch(cmd, args);
  }

  function emit(eventName, payload) {
    const byEvent = listeners.get(eventName);
    if (!byEvent) return;
    for (const handlerId of byEvent.keys()) {
      const callback = callbacks.get(Number(handlerId));
      if (callback) callback({ event: eventName, id: 0, payload });
    }
  }

  mock.emit = emit;

  // event.js exige este objeto interno para dar de baja listeners.
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener() {},
  };

  window.__TAURI_INTERNALS__ = {
    invoke,
    transformCallback(callback) {
      const id = callbackSeq++;
      callbacks.set(id, callback);
      return id;
    },
    unregisterCallback(id) {
      callbacks.delete(id);
    },
    metadata: { currentWindow: { label: "main" } },
  };
})();