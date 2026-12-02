import type { CodeLanguage } from "./format-code";

/** Short unformatted samples to try each language with. */
export const codeSamples: Readonly<Record<CodeLanguage, string>> = {
  css: ".card{display:flex;gap:1rem;padding:calc(1rem + 2px)}.card:hover{box-shadow:0 1px 3px rgba(0,0,0,.2)}@media (min-width:600px){.card{flex-direction:row}}",
  html: '<!doctype html><html><head><title>Sample</title></head><body><main class="page"><h1>Hello</h1><p>Some <b>bold</b> text.</p><ul><li>One</li><li>Two</li></ul></main></body></html>',
  javascript:
    "const total=items.reduce((sum,item)=>{if(item.active){return sum+item.price*item.quantity}return sum},0);export function greet(name){return `Hello, ${name}!`}",
  json: '{"name":"sample","version":"1.0.0","tags":["a","b"],"nested":{"enabled":true,"count":3}}',
  sql: "select u.id, u.name, count(o.id) as orders from users u left join orders o on o.user_id = u.id where u.active = 1 and u.created_at > '2026-01-01' group by u.id, u.name order by orders desc limit 10",
  xml: '<?xml version="1.0" encoding="UTF-8"?><catalog><book id="1"><title>Sample</title><author>Ada</author><tags><tag>math</tag><tag>code</tag></tags></book><book id="2"/></catalog>',
  yaml: "name:   sample\nservices:\n    web:\n        image: nginx\n        ports: ['80:80',   '443:443']\n    db: {image: postgres, restart: always}",
};
