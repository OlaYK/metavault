import { createServer } from 'node:http';
import { HOST, PORT } from './config.js';
import { handleRequest } from './app.js';

const server = createServer((request, response) => {
  handleRequest(request, response);
});

server.listen(PORT, HOST, () => {
  console.log(`MetaVault API running at http://${HOST}:${PORT}`);
});
