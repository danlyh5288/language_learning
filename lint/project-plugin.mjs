const TRIPLE_SLASH_DIRECTIVE = /^\/\s*<(reference|amd-module|amd-dependency)\b/;

function isAllowedComment(comment) {
  return comment.type === "Line" && TRIPLE_SLASH_DIRECTIVE.test(comment.value);
}

const noComments = {
  meta: {
    type: "suggestion",
    docs: {
      description:
        "Disallow comments. Express intent through names, types, and small functions instead.",
    },
    messages: {
      noComments:
        "Comments are not allowed. Express the intent through naming, types, or a well-named helper instead.",
    },
    schema: [],
  },
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (comment.type === "Shebang" || isAllowedComment(comment)) continue;
          context.report({ loc: comment.loc, messageId: "noComments" });
        }
      },
    };
  },
};

export default {
  meta: { name: "project" },
  rules: { "no-comments": noComments },
};
