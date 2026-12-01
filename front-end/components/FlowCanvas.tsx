"use client";

import {
  Background,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  Handle,
  MarkerType,
  MiniMap,
  NodeToolbar,
  Position,
  ReactFlow,
  ReactFlowProvider,
  getBezierPath,
  useNodesState,
  type Connection,
  type Edge,
  type EdgeProps,
  type FinalConnectionState,
  type Node,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { apiImageUrl } from "../lib/cards";

export type FlowContent = {
  id: string;
  type: "TOPIC" | "QUESTION";
  title: string;
  question: string | null;
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED";
  visualType?: "IMAGE" | "ICON";
  imageUrl?: string | null;
  iconName?: string | null;
  answers: Array<{
    id: string;
    text: string;
    position: number;
    nextContentId: string | null;
  }>;
};

type Props<T extends FlowContent> = {
  contents: T[];
  busy: boolean;
  onEdit: (content: T) => void;
  onDelete: (content: T) => void;
  onLink: (answerId: string, nextContentId: string | null) => void;
  onCreateNext: (answerId: string, label: string) => void;
  onCreateTopic: () => void;
};

type Menu = { x: number; y: number; answerId: string; label: string; from: string };

const START = "__start";
const POS_KEY = "tenger-flow-positions-v1";
const COL = 380;
const ROW = 300;

const STATUS: Record<FlowContent["status"], string> = {
  PUBLISHED: "Нийтэлсэн",
  DRAFT: "Ноорог",
  ARCHIVED: "Архив",
};

function snippet(text: string, length: number) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > length ? flat.slice(0, length) + "…" : flat;
}

function readPositions(): Record<string, { x: number; y: number }> {
  try {
    return JSON.parse(localStorage.getItem(POS_KEY) || "{}");
  } catch {
    return {};
  }
}
function savePositions(nodes: Node[]) {
  try {
    localStorage.setItem(
      POS_KEY,
      JSON.stringify(Object.fromEntries(nodes.map((n) => [n.id, n.position]))),
    );
  } catch {
    /* Layout memory is a convenience only. */
  }
}

/** Left-to-right layout: each step one column further than the answer that leads to it. */
function autoLayout(contents: FlowContent[]) {
  const byId = new Map(contents.map((c) => [c.id, c]));
  const depth = new Map<string, number>();
  const queue = contents.filter((c) => c.type === "TOPIC").map((c) => c.id);
  queue.forEach((id) => depth.set(id, 1));
  while (queue.length) {
    const id = queue.shift()!;
    for (const a of byId.get(id)?.answers ?? []) {
      if (a.nextContentId && byId.has(a.nextContentId) && !depth.has(a.nextContentId)) {
        depth.set(a.nextContentId, depth.get(id)! + 1);
        queue.push(a.nextContentId);
      }
    }
  }
  const last = Math.max(1, ...depth.values()) + 1;
  const rows = new Map<number, number>();
  const result: Record<string, { x: number; y: number }> = {};
  for (const c of contents) {
    const d = depth.get(c.id) ?? last; // unreachable questions park in a final column
    const row = rows.get(d) ?? 0;
    rows.set(d, row + 1);
    result[c.id] = { x: d * COL, y: row * ROW };
  }
  const topicRows = rows.get(1) ?? 1;
  result[START] = { x: 0, y: Math.max(0, ((topicRows - 1) * ROW) / 2) };
  return result;
}

type Actions = {
  busy: boolean;
  openMenu: (menu: Menu) => void;
  edit: (id: string) => void;
  remove: (id: string) => void;
  unlink: (answerId: string) => void;
  linkedIds: Set<string>;
};
const ActionsContext = createContext<Actions | null>(null);
const useActions = () => useContext(ActionsContext)!;

type ContentNode = Node<{ content: FlowContent }, "content">;
type StartNode = Node<{ topics: number; onCreateTopic: () => void }, "start">;

function StartCard({ data }: NodeProps<StartNode>) {
  return (
    <div className="flow-node flow-start">
      <div className="flow-node-head">
        <span className="flow-icon" aria-hidden="true">⚡</span>
        <div>
          <small>Эхлэх үед…</small>
          <strong>Хэрэглэгч нүүр хуудаснаас сэдэв сонгоно</strong>
        </div>
      </div>
      <p className="flow-muted">{data.topics} сэдэв нүүрэнд харагдаж байна</p>
      <button type="button" className="flow-dashed nodrag" onClick={data.onCreateTopic}>
        + Шинэ сэдэв
      </button>
      <div className="flow-port-row">
        <span>Дараа нь</span>
        <Handle type="source" position={Position.Right} id="start" isConnectable={false} className="flow-handle is-linked" />
      </div>
    </div>
  );
}

function ContentCard({ data, selected }: NodeProps<ContentNode>) {
  const { content } = data;
  const actions = useActions();
  const reachable = content.type === "TOPIC" || actions.linkedIds.has(content.id);
  const image =
    content.visualType === "IMAGE" && content.imageUrl ? apiImageUrl(content.imageUrl) : null;
  return (
    <div className={"flow-node" + (selected ? " is-selected" : "") + (reachable ? "" : " is-orphan")}>
      <NodeToolbar isVisible={selected} position={Position.Top} className="flow-toolbar">
        <button type="button" title="Засах" aria-label="Засах" onClick={() => actions.edit(content.id)}>
          ✎
        </button>
        <button
          type="button"
          title="Устгах"
          aria-label="Устгах"
          className="danger"
          disabled={actions.busy}
          onClick={() => actions.remove(content.id)}
        >
          🗑
        </button>
      </NodeToolbar>
      <Handle type="target" position={Position.Left} className="flow-handle flow-target" />
      <div className="flow-node-head">
        {image ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={image} alt="" className="flow-thumb" />
        ) : (
          <span className="flow-icon" aria-hidden="true">{content.iconName || "✧"}</span>
        )}
        <div>
          <small>
            {content.type === "TOPIC" ? "Сэдэв" : "Асуулт"} ·{" "}
            <span className={"flow-status s-" + content.status}>{STATUS[content.status]}</span>
          </small>
          <strong>{content.title}</strong>
        </div>
      </div>
      {content.question && content.question !== content.title && (
        <p className="flow-muted">{snippet(content.question, 80)}</p>
      )}
      {!reachable && <p className="flow-warn">Аль ч хариулттай холбогдоогүй</p>}
      {new Set(content.answers.map((a) => a.text.trim().toLowerCase())).size <
        content.answers.length && (
        <p className="flow-warn">
          ⚠ Зарим хариулт ижил тексттэй — аль картыг сонгосон ч адилхан гарна
        </p>
      )}
      <ol className="flow-answers">
        {content.answers.map((answer) => {
          const linked = !!answer.nextContentId;
          const label = `${content.title} → Хариулт ${answer.position}`;
          return (
            <li key={answer.id}>
              <span className="flow-answer-text">
                <b>{answer.position}</b> {snippet(answer.text, 42)}
              </span>
              {!linked && (
                <button
                  type="button"
                  className="flow-add nodrag"
                  aria-label={label + " — дараагийн алхам нэмэх"}
                  disabled={actions.busy}
                  onClick={(e) => {
                    e.stopPropagation();
                    const r = e.currentTarget.getBoundingClientRect();
                    actions.openMenu({ x: r.right + 8, y: r.top, answerId: answer.id, label, from: content.id });
                  }}
                >
                  +
                </button>
              )}
              <Handle
                type="source"
                position={Position.Right}
                id={answer.id}
                className={"flow-handle" + (linked ? " is-linked" : "")}
              />
            </li>
          );
        })}
      </ol>
    </div>
  );
}

type LinkEdge = Edge<{ answerId?: string }, "link">;

function LinkLine(props: EdgeProps<LinkEdge>) {
  const actions = useActions();
  const [path, labelX, labelY] = getBezierPath(props);
  return (
    <>
      <BaseEdge path={path} markerEnd={props.markerEnd} style={props.style} />
      {props.selected && props.data?.answerId && (
        <EdgeLabelRenderer>
          <button
            type="button"
            className="flow-edge-remove nodrag nopan"
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
            onClick={() => actions.unlink(props.data!.answerId!)}
            aria-label="Холболтыг салгах"
          >
            ✕ Салгах
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

const nodeTypes = { content: ContentCard, start: StartCard };
const edgeTypes = { link: LinkLine };

function Canvas<T extends FlowContent>({
  contents,
  busy,
  onEdit,
  onDelete,
  onLink,
  onCreateNext,
  onCreateTopic,
}: Props<T>) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [picking, setPicking] = useState(false);
  const byId = useMemo(() => new Map(contents.map((c) => [c.id, c])), [contents]);
  const linkedIds = useMemo(
    () => new Set(contents.flatMap((c) => c.answers.map((a) => a.nextContentId ?? ""))),
    [contents],
  );
  const topics = contents.filter((c) => c.type === "TOPIC");

  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  useEffect(() => {
    const auto = autoLayout(contents);
    const saved = readPositions();
    // Keep positions already on screen, then saved ones, then the auto layout.
    setNodes((current) => {
      const onScreen = new Map(current.map((n) => [n.id, n.position]));
      const place = (id: string) => onScreen.get(id) ?? saved[id] ?? auto[id];
      return [
        {
          id: START,
          type: "start",
          position: place(START),
          deletable: false,
          data: { topics: contents.filter((c) => c.type === "TOPIC").length, onCreateTopic },
        },
        ...contents.map((c) => ({
          id: c.id,
          type: "content",
          position: place(c.id),
          deletable: false,
          data: { content: c },
        })),
      ];
    });
  }, [contents, setNodes, onCreateTopic]);

  const edges = useMemo<LinkEdge[]>(() => {
    const style = { stroke: "#8a97a8", strokeWidth: 1.6 };
    const markerEnd = { type: MarkerType.ArrowClosed, color: "#8a97a8" };
    return [
      ...contents
        .filter((c) => c.type === "TOPIC")
        .map((c) => ({
          id: "start-" + c.id,
          type: "link" as const,
          source: START,
          sourceHandle: "start",
          target: c.id,
          deletable: false,
          selectable: false,
          style,
          markerEnd,
          data: {},
        })),
      ...contents.flatMap((c) =>
        c.answers
          .filter((a) => a.nextContentId && byId.has(a.nextContentId))
          .map((a) => ({
            id: "a-" + a.id,
            type: "link" as const,
            source: c.id,
            sourceHandle: a.id,
            target: a.nextContentId!,
            style,
            markerEnd,
            data: { answerId: a.id },
          })),
      ),
    ];
  }, [contents, byId]);

  const actions: Actions = {
    busy,
    linkedIds,
    openMenu: (m) => {
      setPicking(false);
      setMenu(m);
    },
    edit: (id) => {
      const c = byId.get(id);
      if (c) onEdit(c);
    },
    remove: (id) => {
      const c = byId.get(id);
      if (c) onDelete(c);
    },
    unlink: (answerId) => onLink(answerId, null),
  };

  function connect(c: Connection) {
    if (!c.sourceHandle || c.source === START || c.source === c.target) return;
    onLink(c.sourceHandle, c.target);
  }

  // Dropping a line on empty canvas opens the "what comes next?" menu, like ManyChat.
  function connectEnd(event: MouseEvent | TouchEvent, state: FinalConnectionState) {
    if (state.isValid || !state.fromHandle?.id || state.fromNode?.id === START) return;
    const content = byId.get(state.fromNode!.id);
    const answer = content?.answers.find((a) => a.id === state.fromHandle!.id);
    if (!content || !answer) return;
    const point = "changedTouches" in event ? event.changedTouches[0] : event;
    setPicking(false);
    setMenu({
      x: point.clientX,
      y: point.clientY,
      answerId: answer.id,
      label: `${content.title} → Хариулт ${answer.position}`,
      from: content.id,
    });
  }

  return (
    <ActionsContext.Provider value={actions}>
      <div className="flow-canvas" aria-label="Асуултын урсгал">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onNodeDragStop={(_, __, all) => savePositions(nodes.map((n) => all.find((m) => m.id === n.id) ?? n))}
          onNodeClick={(_, node) => node.id !== START && actions.edit(node.id)}
          onConnect={connect}
          onConnectEnd={connectEnd}
          onEdgesDelete={(deleted) =>
            deleted.forEach((e) => e.data?.answerId && onLink(e.data.answerId as string, null))
          }
          onPaneClick={() => setMenu(null)}
          deleteKeyCode={["Backspace", "Delete"]}
          fitView
          fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
          minZoom={0.2}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={22} size={1.2} color="#cfd5cc" />
          <Controls showInteractive={false} />
          <MiniMap pannable zoomable nodeColor="#dde5d5" maskColor="#f5f3edcc" style={{ width: 150, height: 100 }} />
        </ReactFlow>
        {topics.length === 0 && (
          <div className="flow-empty">
            <p>Урсгал хоосон байна.</p>
            <button type="button" className="flow-primary" onClick={onCreateTopic}>
              + Эхний сэдвээ нэмэх
            </button>
          </div>
        )}
        <p className="flow-hint">
          Хариултын цэгээс татаж өөр карт руу холбоно · Хоосон газар тавибал шинэ алхам нэмнэ · Шугам дээр дарж салгана
        </p>
      </div>
      {menu && (
        <div
          className="flow-menu"
          role="menu"
          style={{
            left: Math.min(menu.x, window.innerWidth - 280),
            top: Math.min(menu.y, window.innerHeight - 320),
          }}
        >
          {!picking ? (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenu(null);
                  onCreateNext(menu.answerId, menu.label);
                }}
              >
                + Шинэ асуулт
              </button>
              <button type="button" role="menuitem" onClick={() => setPicking(true)}>
                ↪ Байгаа асуулттай холбох
              </button>
              <button type="button" role="menuitem" className="muted" onClick={() => setMenu(null)}>
                Болих
              </button>
            </>
          ) : (
            <>
              <p>Аль асуулт руу үргэлжлэх вэ?</p>
              <div className="flow-menu-list">
                {contents
                  .filter((c) => c.id !== menu.from)
                  .map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setMenu(null);
                        onLink(menu.answerId, c.id);
                      }}
                    >
                      {c.title}
                      <small>{c.type === "TOPIC" ? "Сэдэв" : "Асуулт"}</small>
                    </button>
                  ))}
              </div>
              <button type="button" role="menuitem" className="muted" onClick={() => setPicking(false)}>
                ← Буцах
              </button>
            </>
          )}
        </div>
      )}
    </ActionsContext.Provider>
  );
}

/** ManyChat-style canvas: drag nodes, pull a line from an answer to the next question. */
export default function FlowCanvas<T extends FlowContent>(props: Props<T>) {
  return (
    <ReactFlowProvider>
      <Canvas {...props} />
    </ReactFlowProvider>
  );
}
