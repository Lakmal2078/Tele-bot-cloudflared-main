// Offline fixture rendering only: not a sanitizer for untrusted live HTML.
import { parse, parseFragment, serialize, defaultTreeAdapter as tree } from "parse5";
import type { DefaultTreeAdapterTypes as Types } from "parse5";

export function staticPreview(html: string): string {
  const doc = parse(html);
  function clean(parent: Types.ParentNode) {
    for (const node of [...parent.childNodes]) {
      if (tree.isTextNode(node) && node.value === "Bot: Checking...") node.value = "Bot: Offline fixture";
      if ("tagName" in node) {
        if (["script", "iframe", "object", "embed", "base", "template", "meta", "link"].includes(node.tagName)) {
          tree.detachNode(node);
          continue;
        }
        node.attrs = node.attrs.filter(a => !a.name.startsWith("on") && !["href", "action", "formaction", "srcdoc", "ping", "target"].includes(a.name));
        if (node.tagName === "a") node.attrs.push({ name: "aria-disabled", value: "true" });
        clean(node);
      }
    }
  }
  clean(doc);
  const root = doc.childNodes.find((n): n is Types.Element => "tagName" in n && n.tagName === "html")!;
  const head = root.childNodes.find((n): n is Types.Element => "tagName" in n && n.tagName === "head")!;
  const body = root.childNodes.find((n): n is Types.Element => "tagName" in n && n.tagName === "body")!;
  const meta = parseFragment(head, '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; form-action \'none\'; base-uri \'none\'">', {}).childNodes;
  for (const child of [...meta].reverse()) {
    if (head.childNodes[0]) tree.insertBefore(head, child, head.childNodes[0]);
    else tree.appendChild(head, child);
  }
  const badge = parseFragment(body, '<div style="position:fixed;right:10px;bottom:10px;z-index:9999;padding:6px 10px;background:#fbbf24;color:#080d16;font:600 12px system-ui;border-radius:5px">OFFLINE · SYNTHETIC DATA</div>', {}).childNodes[0];
  if (body.childNodes[0]) tree.insertBefore(body, badge, body.childNodes[0]);
  else tree.appendChild(body, badge);
  return serialize(doc);
}
