import 'dotenv/config';
import { createApp } from './app';
import { createDatabase } from './database';
import { resolveJwtSecret } from './models/auth';

const port = Number(process.env.PORT ?? 3000);
const jwtSecret = resolveJwtSecret();
const db = createDatabase();
const app = createApp({ db, jwtSecret });

app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});
