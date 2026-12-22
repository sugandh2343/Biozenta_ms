// Hostinger may resolve a Nest entry file relative to the build output.
const { writeFileSync } = require("node:fs");
writeFileSync("dist/server-entry.js", 'require("../server-entry.js");\n');
