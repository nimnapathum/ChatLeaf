import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

window.showCode = (parent, doc, { wrap = false, height } = {}) => new EditorView({
  parent,
  state: EditorState.create({
    doc,
    extensions: [
      EditorState.readOnly.of(true),
      EditorView.contentAttributes.of({ "data-language": "javascript" }),
      wrap ? EditorView.lineWrapping : [],
      EditorView.theme({ "&": height ? { height } : {}, ".cm-scroller": { overflow: "auto", fontFamily: "monospace", lineHeight: "20px" } }),
    ],
  }),
});
