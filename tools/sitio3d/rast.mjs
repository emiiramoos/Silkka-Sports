import { createRequire } from "node:module"; import fs from "node:fs";
const { chromium } = createRequire(import.meta.url)(process.env.NODE_PATH + "/playwright");
const B=new URL("../../apps/web/public/brand/",import.meta.url).pathname; fs.mkdirSync("tex",{recursive:true}); const b=await chromium.launch();
for (const [f,w,h] of [["silkka-icon",2088,1836],["silkka-wordmark",2448,366]]) { const p=await b.newPage({viewport:{width:w,height:h}});
 await p.setContent(`<body style="margin:0;background:#000"><div style="width:${w}px;height:${h}px">${fs.readFileSync(B+f+".svg","utf8").replace("<svg ",`<svg width="${w}" height="${h}" `)}</div>`);
 await p.screenshot({path:`tex/${f}.png`}); }
await b.close();
