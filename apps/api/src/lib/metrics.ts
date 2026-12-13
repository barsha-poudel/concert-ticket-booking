import { Counter, collectDefaultMetrics, Gauge, Histogram, Registry } from 'prom-client';

export const registry = new Registry();
collectDefaultMetrics({ register: registry });

export const metrics = {
  http: new Histogram({
    name: 'http_request_duration_seconds',
    help: 'Request duration by route',
    labelNames: ['method', 'route', 'status'],
    // 0.5 is the booking target, so it needs its own bucket.
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [registry],
  }),
  bookings: new Counter({
    name: 'bookings_total',
    help: 'Booking outcomes',
    labelNames: ['outcome'],
    registers: [registry],
  }),
  payments: new Counter({
    name: 'payments_total',
    help: 'Payment outcomes',
    labelNames: ['outcome'],
    registers: [registry],
  }),
  shed: new Counter({
    name: 'requests_shed_total',
    help: 'Requests refused to protect the database',
    registers: [registry],
  }),
  poolWaiting: new Gauge({
    name: 'db_pool_waiting',
    help: 'Requests waiting for a database connection',
    registers: [registry],
  }),
};
