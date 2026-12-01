import { useEffect, useMemo, useState } from "react";
import { Badge, Button, Modal, Text } from "@mantine/core";
import {
  Boxes,
  ChevronDown,
  ChevronRight,
  CircleHelp,
  Play,
  Plus,
  RefreshCw,
  Server,
  Terminal,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { useConfirm } from "../components/ConfirmProvider";
import {
  callMcpTool,
  createMcpServer,
  deleteMcpServer,
  listMcpServers,
  testMcpServer,
} from "../lib/coreClient";
import type { McpServerInfo, McpToolInfo } from "../lib/types";
import { pickFile, pickFolder } from "../lib/dialogs";
import McpPresetModal from "./McpPresetModal";
import type { McpPreset } from "./mcpPresets";

type Props = {
  onOpenPackages?: (query?: string) => void;
  refreshKey?: number;
};

function splitArgs(value: string): string[] {
  const matches = value.match(/(?:[^\s"]+|"[^"]*")+/g) ?? [];
  return matches.map((item) => item.replace(/^"|"$/g, ""));
}

export default function McpPanel({ onOpenPackages, refreshKey = 0 }: Props) {
  const confirm = useConfirm();
  const [servers, setServers] = useState<McpServerInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [addOpen, setAddOpen] = useState(false);
  const [presetOpen, setPresetOpen] = useState(false);
  const [presetNote, setPresetNote] = useState("");
  const [name, setName] = useState("");
  const [command, setCommand] = useState("");
  const [args, setArgs] = useState("");
  const [envText, setEnvText] = useState("");
  const [argDraft, setArgDraft] = useState("");
  const [timeout, setTimeoutValue] = useState(30);
  const [expanded, setExpanded] = useState("");
  const [callTool, setCallTool] = useState<{
    server: McpServerInfo;
    tool: McpToolInfo;
  } | null>(null);
  const [callArgs, setCallArgs] = useState("{}");
  const [callResult, setCallResult] = useState("");
  const [callBusy, setCallBusy] = useState(false);

  const load = async (announce = false) => {
    const started = Date.now();
    setLoading(true);
    setError("");
    try {
      const rows = await listMcpServers();
      setServers(rows);
      if (announce) {
        const wait = Math.max(0, 450 - (Date.now() - started));
        if (wait > 0) {
          await new Promise<void>((resolve) => window.setTimeout(resolve, wait));
        }
        const enabledCount = rows.filter((server) => server.installed).length;
        setNotice(
          `Обновлено: серверов ${rows.length}, команд ${enabledCount}.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить MCP-серверы");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, [refreshKey]);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 5000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const applyPreset = (preset: McpPreset) => {
    setName(preset.name);
    setCommand(preset.command ?? "");
    setArgs((preset.args ?? []).join(" "));
    setEnvText((preset.envKeys ?? []).map((key) => `${key}=`).join(String.fromCharCode(10)));
    setPresetNote(preset.note ?? "");
    setTimeoutValue(preset.mode === "docker" ? 90 : 60);
    setAddOpen(true);
    setError("");
  };

  const quoteArg = (value: string) =>
    value.includes(" ") ? `"${value.replaceAll('"', '\\"')}"` : value;

  const argList = splitArgs(args);

  const replaceArgs = (next: string[]) => {
    setArgs(next.map(quoteArg).join(" ").trim());
  };

  const addArg = () => {
    const values = splitArgs(argDraft);
    if (!values.length) return;
    replaceArgs([...argList, ...values]);
    setArgDraft("");
  };

  const removeArg = (index: number) => {
    replaceArgs(argList.filter((_, itemIndex) => itemIndex !== index));
  };

  const chooseCommand = async () => {
    const file = await pickFile("Команда MCP", ["exe", "cmd", "bat", "ps1"]);
    if (file) setCommand(file);
  };

  const chooseFolder = async () => {
    const folder = await pickFolder("Папка для MCP");
    if (!folder) return;
    const quoted = quoteArg(folder);
    if (args.includes("{folder}")) {
      setArgs(args.replace("{folder}", quoted));
    } else if (args.includes("{project}")) {
      setArgs(args.replace("{project}", quoted));
    } else {
      setArgs(`${args} ${quoted}`.trim());
    }
  };

  const addServer = async () => {
    if (!name.trim() || !command.trim() || busy) return;
    setBusy("add");
    setError("");
    try {
      const created = await createMcpServer({
        name: name.trim(),
        command: command.trim(),
        args: splitArgs(args),
        env: Object.fromEntries(
          envText
            .split(String.fromCharCode(10))
            .map((line) => line.trim())
            .filter((line) => line.includes("="))
            .map((line) => {
              const index = line.indexOf("=");
              return [line.slice(0, index).trim(), line.slice(index + 1).trim()];
            })
            .filter(([key]) => key),
        ),
        timeout,
      });
      setServers((current) => [...current, created]);
      setName("");
      setCommand("");
      setArgs("");
      setEnvText("");
      setArgDraft("");
      setPresetNote("");
      setAddOpen(false);
      setNotice(`${created.name} добавлен. Проверяю MCP…`);
      await test(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось добавить MCP-сервер");
    } finally {
      setBusy("");
    }
  };

  const test = async (server: McpServerInfo) => {
    setBusy(`test-${server.id}`);
    setError("");
    try {
      const result = await testMcpServer(server.id);
      setServers((current) =>
        current.map((item) => (item.id === server.id ? result.server : item)),
      );
      setExpanded(server.id);
      setNotice(
        result.tools.length
          ? `${server.name}: ${result.tools.length} инструментов`
          : `${server.name}: сервер подключён, инструментов нет`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "MCP-сервер не ответил");
      await load();
    } finally {
      setBusy("");
    }
  };

  const remove = async (server: McpServerInfo) => {
    const ok = await confirm({
      title: "Удалить MCP-сервер?",
      message: `«${server.name}» будет удалён из Kova.`,
      details: ["Сам процесс и его файлы на компьютере не затрагиваются."],
      confirmLabel: "Удалить",
      danger: true,
    });
    if (!ok) return;
    setBusy(`delete-${server.id}`);
    try {
      await deleteMcpServer(server.id);
      setServers((current) => current.filter((item) => item.id !== server.id));
      setNotice(`${server.name} удалён.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось удалить MCP-сервер");
    } finally {
      setBusy("");
    }
  };

  const submitToolCall = async () => {
    if (!callTool || callBusy) return;
    let parsed: Record<string, unknown> = {};
    try {
      parsed = callArgs.trim() ? (JSON.parse(callArgs) as Record<string, unknown>) : {};
    } catch {
      setError("Аргументы должны быть JSON-объектом");
      return;
    }
    setCallBusy(true);
    setError("");
    setCallResult("");
    try {
      const result = await callMcpTool(callTool.server.id, callTool.tool.name, parsed);
      setCallResult(JSON.stringify(result, null, 2));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось вызвать MCP-инструмент");
    } finally {
      setCallBusy(false);
    }
  };

  const enabled = useMemo(
    () => servers.filter((server) => server.installed).length,
    [servers],
  );

  return (
    <div className="kh-agents-panel">
      <div className="kh-agents-panel-head">
        <div>
          <h2>MCP-серверы</h2>
          <p>
            MCP — это инструменты, а не модель: браузер, Git, файлы, база.
            Сначала подключи AI-модель, здесь — только stdio-серверы.
          </p>
        </div>
        <div className="kh-mcp-head-actions">
          <Button
            variant="default"
            size="compact-md"
            leftSection={<RefreshCw size={13} />}
            loading={loading}
            onClick={() => void load(true)}
          >
            Обновить
          </Button>
          <Button
            variant="default"
            size="compact-md"
            leftSection={<Boxes size={13} />}
            onClick={() => setPresetOpen(true)}
          >
            Каталог
          </Button>
          <Button
            color="kova"
            size="compact-md"
            leftSection={<Plus size={13} />}
            onClick={() => {
              setPresetNote("");
              setAddOpen((value) => !value);
            }}
          >
            Добавить MCP
          </Button>
        </div>
      </div>

      {error ? <div className="kh-assets-error">{error}</div> : null}
      {notice ? <div className="kh-assets-notice">{notice}</div> : null}

      <div className="kh-mcp-summary">
        <span>
          <b>{servers.length}</b> серверов
        </span>
        <span>
          <b>{enabled}</b> команд найдено
        </span>
        <button type="button" onClick={() => onOpenPackages?.("mcp")}>
          <Boxes size={13} />
          MCP-пакеты
        </button>
      </div>

      {addOpen ? (
        <section className="kh-mcp-add">
          <div className="kh-mcp-add-head">
            <b>{presetNote ? "Настройка пресета" : "Новый MCP-сервер"}</b>
            <small>
              {presetNote ? (
                presetNote
              ) : (
                <>
                  Команда запускается локально. Для npm-серверов подойдёт{" "}
                  <code>npx -y — package</code>.
                </>
              )}
            </small>
          </div>
          <div className="kh-agents-form">
            <label>
              <span>Название</span>
              <input
                value={name}
                placeholder="например: Filesystem"
                onChange={(event) => setName(event.currentTarget.value)}
              />
            </label>
            <label>
              <span>Команда</span>
              <div className="kh-mcp-command-row">
                <input
                  value={command}
                  placeholder="npx"
                  onChange={(event) => setCommand(event.currentTarget.value)}
                />
                <Button variant="default" size="xs" onClick={() => void chooseCommand()}>
                  Файл
                </Button>
              </div>
              <div className="kh-mcp-command-chips">
                {["npx", "uvx", "python", "docker"].map((value) => (
                  <button
                    type="button"
                    key={value}
                    className={command === value ? "is-active" : ""}
                    onClick={() => setCommand(value)}
                  >
                    {value}
                  </button>
                ))}
              </div>
              <small className="kh-mcp-field-hint">
                npx — Node.js, uvx — Python, docker — контейнер.
              </small>
            </label>
            <label className="is-wide">
              <span>Аргументы</span>
              <div className="kh-mcp-args-row">
                <input
                  value={args}
                  placeholder="-y @modelcontextprotocol/server-filesystem C:/project"
                  onChange={(event) => setArgs(event.currentTarget.value)}
                />
                <Button variant="default" size="xs" onClick={() => void chooseFolder()}>
                  Выбрать папку
                </Button>
              </div>
              <div className="kh-mcp-arg-list">
                {argList.length ? (
                  argList.map((arg, index) => (
                    <span key={`${arg}-${index}`}>
                      <code>{arg}</code>
                      <button
                        type="button"
                        title="Убрать аргумент"
                        onClick={() => removeArg(index)}
                      >
                        <X size={10} />
                      </button>
                    </span>
                  ))
                ) : (
                  <small>Аргументов нет — сервер запустится только с командой.</small>
                )}
              </div>
              <div className="kh-mcp-arg-add">
                <input
                  value={argDraft}
                  placeholder="Добавить аргумент, например --headless"
                  onChange={(event) => setArgDraft(event.currentTarget.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addArg();
                    }
                  }}
                />
                <Button
                  variant="default"
                  size="xs"
                  onClick={addArg}
                  disabled={!argDraft.trim()}
                >
                  Добавить
                </Button>
              </div>
            </label>
            <label className="is-wide">
              <span>Env (KEY=VALUE, по одному на строку)</span>
              <textarea
                rows={2}
                value={envText}
                placeholder="GOOGLE_API_KEY=..."
                onChange={(event) => setEnvText(event.currentTarget.value)}
              />
            </label>
            <label>
              <span>Timeout, сек</span>
              <input
                type="number"
                min={5}
                max={300}
                value={timeout}
                onChange={(event) =>
                  setTimeoutValue(Number(event.currentTarget.value) || 30)
                }
              />
            </label>
            <Button
              size="xs"
              leftSection={<Play size={13} />}
              loading={busy === "add"}
              disabled={!name.trim() || !command.trim()}
              onClick={() => void addServer()}
            >
              Сохранить и проверить
            </Button>
          </div>
        </section>
      ) : null}

      {loading && !servers.length ? (
        <div className="kh-agents-empty">Загружаю MCP-серверы…</div>
      ) : servers.length === 0 ? (
        <div className="kh-agents-empty">
          <Server size={24} strokeWidth={1.2} />
          <b>MCP-серверов пока нет</b>
          <span>
            Добавь stdio-сервер, например Filesystem или свой MCP-мост.
          </span>
        </div>
      ) : (
        <div className="kh-mcp-list">
          {servers.map((server) => {
            const open = expanded === server.id;
            return (
              <article className={`kh-mcp-card${open ? " is-open" : ""}`} key={server.id}>
                <div className="kh-mcp-card-head">
                  <span className="kh-mcp-icon">
                    <Terminal size={15} />
                  </span>
                  <button
                    type="button"
                    className="kh-mcp-title"
                    onClick={() => setExpanded((current) => (current === server.id ? "" : server.id))}
                  >
                    <b>{server.name}</b>
                    <small>
                      {server.command} {server.args.join(" ")}
                    </small>
                  </button>
                  <Badge
                    size="xs"
                    variant="light"
                    color={server.installed ? "teal" : "orange"}
                  >
                    {server.installed ? "команда найдена" : "не найдена"}
                  </Badge>
                  <span className="kh-mcp-tools-count">{server.tools.length} tools</span>
                  {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </div>

                {open ? (
                  <div className="kh-mcp-body">
                    {server.last_error ? (
                      <div className="kh-mcp-error">
                        <CircleHelp size={13} />
                        {server.last_error}
                      </div>
                    ) : null}
                    <div className="kh-mcp-actions">
                      <Button
                        size="xs"
                        variant="default"
                        leftSection={<RefreshCw size={12} />}
                        loading={busy === `test-${server.id}`}
                        onClick={() => void test(server)}
                      >
                        Проверить и получить tools
                      </Button>
                      <Button
                        size="xs"
                        variant="subtle"
                        color="red"
                        leftSection={<Trash2 size={12} />}
                        loading={busy === `delete-${server.id}`}
                        onClick={() => void remove(server)}
                      >
                        Удалить
                      </Button>
                    </div>

                    {server.tools.length ? (
                      <div className="kh-mcp-tools">
                        {server.tools.map((tool) => (
                          <div className="kh-mcp-tool" key={tool.name}>
                            <span className="kh-mcp-tool-icon">
                              <Wrench size={12} />
                            </span>
                            <div>
                              <b>{tool.name}</b>
                              <small>{tool.description || "без описания"}</small>
                            </div>
                            <Button
                              size="xs"
                              variant="subtle"
                              leftSection={<Play size={11} />}
                              onClick={() => {
                                setCallTool({ server, tool });
                                setCallArgs("{}");
                                setCallResult("");
                                setError("");
                              }}
                            >
                              Вызвать
                            </Button>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="kh-mcp-empty">
                        Нажми «Проверить», чтобы получить список инструментов.
                      </div>
                    )}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      )}

      <div className="kh-agents-foot">
        <CircleHelp size={14} />
        <span>
          MCP-сервер — это локальный процесс. Kova не запускает его постоянно:
          подключение и вызов tool происходят по требованию. Разрешения и
          секреты задаются в команде/окружении сервера.
        </span>
      </div>

      <McpPresetModal
        opened={presetOpen}
        onClose={() => setPresetOpen(false)}
        onPick={applyPreset}
      />

      <Modal
        opened={Boolean(callTool)}
        onClose={() => setCallTool(null)}
        title={
          callTool ? `${callTool.server.name} · ${callTool.tool.name}` : "MCP tool"
        }
        centered
        size="lg"
        classNames={{ content: "kh-modal", header: "kh-modal-head", title: "kh-modal-title" }}
      >
        <Text className="kh-modal-hint">
          Аргументы передаются в MCP как JSON-объект. API-запуски Kova могут
          вызывать эти инструменты через `mcp_call`, CLI-провайдеры используют
          собственную конфигурацию MCP.
        </Text>
        <label className="kh-mcp-call-label">
          <span>Аргументы (JSON)</span>
          <textarea
            value={callArgs}
            onChange={(event) => setCallArgs(event.currentTarget.value)}
            rows={6}
            spellCheck={false}
          />
        </label>
        <div className="kh-modal-actions">
          <Button
            color="kova"
            leftSection={<Play size={13} />}
            loading={callBusy}
            onClick={() => void submitToolCall()}
          >
            Вызвать tool
          </Button>
        </div>
        {callResult ? (
          <pre className="kh-mcp-result">{callResult}</pre>
        ) : null}
      </Modal>
    </div>
  );
}
