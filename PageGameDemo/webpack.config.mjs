import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { renderTemplate } from "./src/common/template.mjs";

const pages = {
  index: "荒野游乐场",
  login: "登录 · 荒野游乐场",
  scene: "游戏中 · 荒野游乐场",
};

const sourceRoot = new URL("./src/", import.meta.url);
const documentTemplate = "common/templates/document.html";
const homeLinkTemplate = "common/templates/home-link.html";
const stylesheet = "styles.css";
const stylesheetSource = `styles/${stylesheet}`;
const sourceFiles = [
  documentTemplate,
  homeLinkTemplate,
  stylesheetSource,
  ...Object.keys(pages).map((page) => pageSource(page, "html")),
];

function pageSource(page, extension) {
  return `pages/${page}/${page}.${extension}`;
}

const pageAssets = {
  apply(compiler) {
    const name = "PageAssets";
    const { Compilation, sources } = compiler.webpack;

    compiler.hooks.thisCompilation.tap(name, (compilation) => {
      compilation.hooks.processAssets.tapPromise(
        { name, stage: Compilation.PROCESS_ASSETS_STAGE_ADDITIONAL },
        async () => {
          const files = new Map(await Promise.all(sourceFiles.map(async (file) => {
            const path = fileURLToPath(new URL(file, sourceRoot));
            compilation.fileDependencies.add(path);
            return [file, (await readFile(path, "utf8")).trimEnd()];
          })));

          for (const [page, title] of Object.entries(pages)) {
            const content = renderTemplate(files.get(pageSource(page, "html")), {
              homeLink: files.get(homeLinkTemplate),
            });
            const html = renderTemplate(files.get(documentTemplate), {
              title,
              script: `${page}.js`,
              content,
            });
            compilation.emitAsset(`${page}.html`, new sources.RawSource(`${html}\n`));
          }

          compilation.emitAsset(stylesheet, new sources.RawSource(`${files.get(stylesheetSource)}\n`));
        },
      );
    });
  },
};

export default {
  mode: "production",
  context: fileURLToPath(sourceRoot),
  entry: Object.fromEntries(Object.keys(pages).map((page) => [page, `./${pageSource(page, "mjs")}`])),
  module: {
    rules: [
      {
        test: /\.html$/,
        include: fileURLToPath(new URL("common/templates/", sourceRoot)),
        type: "asset/source",
      },
    ],
  },
  output: {
    path: fileURLToPath(new URL("./dist", import.meta.url)),
    filename: "[name].js",
    clean: true,
  },
  plugins: [pageAssets],
};
