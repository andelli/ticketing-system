import '@fastify/jwt';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: { sub: string; role: 'ENGINEER' | 'MANAGER'; name: string; email: string };
    user: { sub: string; role: 'ENGINEER' | 'MANAGER'; name: string; email: string };
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: import('fastify').FastifyRequest, reply: import('fastify').FastifyReply) => Promise<void>;
    requireManager: (request: import('fastify').FastifyRequest, reply: import('fastify').FastifyReply) => Promise<void>;
    maxUploadBytes: number;
  }
}
