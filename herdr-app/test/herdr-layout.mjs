// The shape of Herdr 0.1.20's layouts/main.json, trimmed to the nodes the script
// touches and the ones around them.
export function main() {
  return {
    id: "root",
    type: "row",
    options: {
      pane_gaps: {
        kind: "choice",
        default: "off",
        label: "Pane gaps",
        set: { 4: {}, 8: { main: { background: "chrome", content: { pane: { gap: 8 } } } }, 12: {} },
      },
      space_marks: { kind: "choice", default: "dot" },
    },
    background: "sidebar",
    children: [
      {
        id: "sidebar",
        type: "column",
        size: 268,
        children: [
          { id: "sidebar-top", content: { mod: "sheet-side", props: { part: "top" } } },
          {
            id: "sidebar-lists",
            type: "column",
            children: [
              { id: "spaces", content: { mod: "sheet-side", props: { part: "spaces" } } },
              { id: "agents", content: { mod: "sheet-side", props: { part: "agents" } } },
            ],
          },
          { id: "sidebar-footer", content: { mod: "sheet-side", props: { part: "foot" } } },
        ],
      },
      {
        id: "work",
        type: "column",
        children: [
          { id: "tabs", content: { mod: "sheet-tabs" } },
          { id: "main", content: { kind: "workspace", pane: { header: { content: { mod: "sheet-pane" } } } } },
          {
            id: "panel-body",
            type: "stack",
            children: [
              { id: "files", content: { mod: "files", props: { bare: true } } },
              { id: "changes", content: { mod: "changes", props: { bare: true } } },
            ],
          },
        ],
      },
    ],
  };
}
