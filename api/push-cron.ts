import { neon } from '@neondatabase/serverless';
import { pushCron } from '../server/push.js';

export default {
  fetch(request: Request) {
    return pushCron(request, neon(process.env.DATABASE_URL!));
  },
};
