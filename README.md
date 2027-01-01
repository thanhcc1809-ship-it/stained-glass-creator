# Stained Glass Pattern Creator
## Deploy
1. Push this folder to a GitHub repository.
2. In Netlify, import the repository and deploy (settings come from netlify.toml).
3. In Cloudflare, create an API token with Account Settings: Read, Workers AI: Read and Workers AI: Edit.
4. Open the site, paste the token, click Connect.

Local: `npm install`, then `npx netlify-cli dev`. Tests: `npm test`.

## Notes
- Models are listed in netlify/functions/api.ts. Use the Workers Free plan if you must never be billed; on a paid plan, usage above the free allocation is charged.
- The token is kept in page memory only and is lost on refresh.
- Request throttling is per function instance (best effort).
- Projects are saved in this browser (localStorage).
