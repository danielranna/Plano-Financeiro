const path = require("path");

const pdfParse = require(path.join(process.cwd(), "node_modules", "pdf-parse"));

const chunks = [];
process.stdin.on("data", (chunk) => chunks.push(chunk));
process.stdin.on("end", () => {
  const buffer = Buffer.concat(chunks);
  Promise.resolve()
    .then(() => pdfParse(buffer))
    .then((data) => {
      process.stdout.write(data && data.text ? data.text : "");
    })
    .catch((error) => {
      process.stderr.write(error && error.stack ? error.stack : String(error));
      process.exit(1);
    });
});

process.stdin.on("error", (error) => {
  process.stderr.write(error && error.stack ? error.stack : String(error));
  process.exit(1);
});
