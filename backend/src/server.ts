import 'dotenv/config';
import { createApp } from './app';
import { createDatabase } from './database';

const port = Number(process.env.PORT ?? 3000);
const db = createDatabase();
const app = createApp({ db });

app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});
