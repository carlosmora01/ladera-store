import { AppModule } from './app.module.js';
import { createNestApp } from './shared/infrastructure/nest/create-nest-app.js';

const app = await createNestApp({ modules: [AppModule], swagger: true });
await app.listen(Number(process.env.PORT ?? 3000), '0.0.0.0');
