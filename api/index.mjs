import { createApp } from '../server/src/index.js';

const app = createApp();

export const config = { api: { bodyParser: false } };
export default app;
