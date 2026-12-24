import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { ST_JOSEPH_ROUTES } from '../data/stJosephRoutes.js';

type Row = Record<string, any>;
type TableName =
  | 'users'
  | 'students'
  | 'teachers'
  | 'drivers'
  | 'buses'
  | 'routes'
  | 'route_stops'
  | 'bus_assignments'
  | 'trips'
  | 'bus_locations'
  | 'wait_requests'
  | 'notifications'
  | 'boarding_events';

const MODEL_TO_TABLE: Record<string, TableName> = {
  user: 'users',
  student: 'students',
  teacher: 'teachers',
  driver: 'drivers',
  bus: 'buses',
  route: 'routes',
  routeStop: 'route_stops',
  busAssignment: 'bus_assignments',
  trip: 'trips',
  busLocation: 'bus_locations',
  waitRequest: 'wait_requests',
  notification: 'notifications',
  boardingEvent: 'boarding_events',
};

const UNIQUE_FIELDS: Record<TableName, string[][]> = {
  users: [['username'], ['email']],
  students: [['userId'], ['registrationNumber']],
  teachers: [['userId'], ['teacherId']],
  drivers: [['userId']],
  buses: [['busNumber']],
  routes: [['routeCode']],
  route_stops: [['routeId', 'sequenceOrder']],
  bus_assignments: [],
  trips: [],
  bus_locations: [],
  wait_requests: [],
  notifications: [],
  boarding_events: [['userId', 'tripId', 'stopId', 'eventType']],
};

type RelationDef = {
  table: TableName;
  type: 'one-from-parent' | 'one-from-child' | 'many';
  fk: string; // foreign key column
};

const RELATIONS: Record<TableName, Record<string, RelationDef>> = {
  users: {
    student: { table: 'students', type: 'one-from-child', fk: 'userId' },
    teacher: { table: 'teachers', type: 'one-from-child', fk: 'userId' },
    driver: { table: 'drivers', type: 'one-from-child', fk: 'userId' },
    notifications: { table: 'notifications', type: 'many', fk: 'userId' },
    boardingEvents: { table: 'boarding_events', type: 'many', fk: 'userId' },
  },
  students: {
    user: { table: 'users', type: 'one-from-parent', fk: 'userId' },
    waitRequests: { table: 'wait_requests', type: 'many', fk: 'studentId' },
  },
  teachers: {
    user: { table: 'users', type: 'one-from-parent', fk: 'userId' },
  },
  drivers: {
    user: { table: 'users', type: 'one-from-parent', fk: 'userId' },
    assignments: { table: 'bus_assignments', type: 'many', fk: 'driverId' },
    trips: { table: 'trips', type: 'many', fk: 'driverId' },
  },
  buses: {
    currentRoute: { table: 'routes', type: 'one-from-parent', fk: 'currentRouteId' },
    assignments: { table: 'bus_assignments', type: 'many', fk: 'busId' },
    trips: { table: 'trips', type: 'many', fk: 'busId' },
    locations: { table: 'bus_locations', type: 'many', fk: 'busId' },
    waitRequests: { table: 'wait_requests', type: 'many', fk: 'busId' },
  },
  routes: {
    stops: { table: 'route_stops', type: 'many', fk: 'routeId' },
    buses: { table: 'buses', type: 'many', fk: 'currentRouteId' },
    trips: { table: 'trips', type: 'many', fk: 'routeId' },
  },
  route_stops: {
    route: { table: 'routes', type: 'one-from-parent', fk: 'routeId' },
    waitRequests: { table: 'wait_requests', type: 'many', fk: 'stopId' },
    boardingEvents: { table: 'boarding_events', type: 'many', fk: 'stopId' },
  },
  bus_assignments: {
    bus: { table: 'buses', type: 'one-from-parent', fk: 'busId' },
    driver: { table: 'drivers', type: 'one-from-parent', fk: 'driverId' },
  },
  trips: {
    bus: { table: 'buses', type: 'one-from-parent', fk: 'busId' },
    driver: { table: 'drivers', type: 'one-from-parent', fk: 'driverId' },
    route: { table: 'routes', type: 'one-from-parent', fk: 'routeId' },
    locations: { table: 'bus_locations', type: 'many', fk: 'tripId' },
    waitRequests: { table: 'wait_requests', type: 'many', fk: 'tripId' },
    boardingEvents: { table: 'boarding_events', type: 'many', fk: 'tripId' },
  },
  bus_locations: {
    trip: { table: 'trips', type: 'one-from-parent', fk: 'tripId' },
    bus: { table: 'buses', type: 'one-from-parent', fk: 'busId' },
  },
  wait_requests: {
    student: { table: 'students', type: 'one-from-parent', fk: 'studentId' },
    bus: { table: 'buses', type: 'one-from-parent', fk: 'busId' },
    trip: { table: 'trips', type: 'one-from-parent', fk: 'tripId' },
    stop: { table: 'route_stops', type: 'one-from-parent', fk: 'stopId' },
  },
  notifications: {
    user: { table: 'users', type: 'one-from-parent', fk: 'userId' },
  },
  boarding_events: {
    user: { table: 'users', type: 'one-from-parent', fk: 'userId' },
    trip: { table: 'trips', type: 'one-from-parent', fk: 'tripId' },
    stop: { table: 'route_stops', type: 'one-from-parent', fk: 'stopId' },
  },
};

function makeId(): string {
  return crypto.randomBytes(10).toString('hex');
}

function makePrismaErr(code: 'P2002' | 'P2025', message: string, target?: string[]) {
  const err = new Error(message) as Error & { code: string; meta?: { target?: string[] } };
  err.code = code;
  if (target) err.meta = { target };
  return err;
}

class MemoryStore {
  tables: Record<TableName, Row[]> = {
    users: [],
    students: [],
    teachers: [],
    drivers: [],
    buses: [],
    routes: [],
    route_stops: [],
    bus_assignments: [],
    trips: [],
    bus_locations: [],
    wait_requests: [],
    notifications: [],
    boarding_events: [],
  };

  seeded = false;
  seedPromise: Promise<void> | null = null;

  getRelationRows(table: TableName, row: Row, relName: string): Row[] {
    const def = RELATIONS[table]?.[relName];
    if (!def) return [];
    const targetRows = this.tables[def.table];
    if (def.type === 'one-from-parent') {
      const fkVal = row[def.fk];
      if (fkVal === null || fkVal === undefined) return [];
      const found = targetRows.find((r) => r.id === fkVal);
      return found ? [found] : [];
    }
    return targetRows.filter((r) => r[def.fk] === row.id);
  }

  matchesFilter(table: TableName, row: Row, where: Row | undefined): boolean {
    if (!where) return true;
    for (const [key, cond] of Object.entries(where)) {
      if (cond === undefined) continue;
      if (key === 'OR' && Array.isArray(cond)) {
        if (!cond.some((sub) => this.matchesFilter(table, row, sub))) return false;
        continue;
      }
      if (key === 'AND' && Array.isArray(cond)) {
        if (!cond.every((sub) => this.matchesFilter(table, row, sub))) return false;
        continue;
      }
      // Composite unique lookup e.g. userId_tripId_stopId_eventType
      if (key === 'userId_tripId_stopId_eventType' && cond && typeof cond === 'object') {
        if (!this.matchesFilter(table, row, cond)) return false;
        continue;
      }
      // Relation filter
      const relDef = RELATIONS[table]?.[key];
      if (relDef && cond && typeof cond === 'object') {
        const relRows = this.getRelationRows(table, row, key);
        if ('some' in cond) {
          if (!relRows.some((rr) => this.matchesFilter(relDef.table, rr, cond.some))) return false;
          continue;
        }
        if ('every' in cond) {
          if (!relRows.every((rr) => this.matchesFilter(relDef.table, rr, cond.every))) return false;
          continue;
        }
        if ('none' in cond) {
          if (relRows.some((rr) => this.matchesFilter(relDef.table, rr, cond.none))) return false;
          continue;
        }
        if (relRows.length === 0) return false;
        if (!this.matchesFilter(relDef.table, relRows[0], cond)) return false;
        continue;
      }

      const val = row[key];
      if (cond === null) {
        if (val !== null && val !== undefined) return false;
        continue;
      }
      if (typeof cond !== 'object' || cond instanceof Date) {
        if (cond instanceof Date) {
          if (!(val instanceof Date) || val.getTime() !== cond.getTime()) return false;
        } else if (val !== cond) {
          return false;
        }
        continue;
      }
      // Operator object
      const insensitive = cond.mode === 'insensitive';
      if ('equals' in cond) {
        if (insensitive && typeof val === 'string' && typeof cond.equals === 'string') {
          if (val.toLowerCase() !== cond.equals.toLowerCase()) return false;
        } else if (val !== cond.equals) {
          return false;
        }
      }
      if ('contains' in cond) {
        if (typeof val !== 'string' || typeof cond.contains !== 'string') return false;
        const hay = insensitive ? val.toLowerCase() : val;
        const needle = insensitive ? cond.contains.toLowerCase() : cond.contains;
        if (!hay.includes(needle)) return false;
      }
      if ('in' in cond && Array.isArray(cond.in)) {
        if (!cond.in.includes(val)) return false;
      }
      if ('not' in cond) {
        if (val === cond.not) return false;
      }
      if ('gt' in cond) {
        const cmp = cond.gt instanceof Date ? cond.gt.getTime() : cond.gt;
        const cur = val instanceof Date ? val.getTime() : val;
        if (cur === null || cur === undefined || !(cur > cmp)) return false;
      }
      if ('gte' in cond) {
        const cmp = cond.gte instanceof Date ? cond.gte.getTime() : cond.gte;
        const cur = val instanceof Date ? val.getTime() : val;
        if (cur === null || cur === undefined || !(cur >= cmp)) return false;
      }
      if ('lt' in cond) {
        const cmp = cond.lt instanceof Date ? cond.lt.getTime() : cond.lt;
        const cur = val instanceof Date ? val.getTime() : val;
        if (cur === null || cur === undefined || !(cur < cmp)) return false;
      }
      if ('lte' in cond) {
        const cmp = cond.lte instanceof Date ? cond.lte.getTime() : cond.lte;
        const cur = val instanceof Date ? val.getTime() : val;
        if (cur === null || cur === undefined || !(cur <= cmp)) return false;
      }
    }
    return true;
  }

  sortRows(rows: Row[], orderBy: any): Row[] {
    if (!orderBy) return rows;
    const specs = Array.isArray(orderBy) ? orderBy : [orderBy];
    return [...rows].sort((a, b) => {
      for (const spec of specs) {
        const [field, rawDir] = Object.entries(spec)[0] ?? [];
        if (!field) continue;
        const dir = typeof rawDir === 'object' && rawDir !== null ? (rawDir as any).sort : rawDir;
        const mult = dir === 'desc' ? -1 : 1;
        const va = a[field];
        const vb = b[field];
        if (va === vb) continue;
        if (va === null || va === undefined) return 1;
        if (vb === null || vb === undefined) return -1;
        const ca = va instanceof Date ? va.getTime() : va;
        const cb = vb instanceof Date ? vb.getTime() : vb;
        if (ca < cb) return -1 * mult;
        if (ca > cb) return 1 * mult;
      }
      return 0;
    });
  }

  projectRow(table: TableName, row: Row, args?: { include?: Row; select?: Row }): Row {
    if (!row) return row;
    const clone = (r: Row) => {
      const out: Row = {};
      for (const [k, v] of Object.entries(r)) {
        out[k] = v instanceof Date ? new Date(v.getTime()) : v;
      }
      return out;
    };

    const spec = args?.select ?? args?.include;
    const isSelect = Boolean(args?.select);

    const out: Row = isSelect ? {} : clone(row);
    if (!spec) return out;

    for (const [key, cfg] of Object.entries(spec)) {
      if (!cfg) continue;
      if (key === '_count' && typeof cfg === 'object' && cfg.select) {
        const counts: Record<string, number> = {};
        for (const relName of Object.keys(cfg.select)) {
          if (cfg.select[relName]) {
            counts[relName] = this.getRelationRows(table, row, relName).length;
          }
        }
        out._count = counts;
        continue;
      }
      const relDef = RELATIONS[table]?.[key];
      if (relDef) {
        let relRows = this.getRelationRows(table, row, key);
        const relArgs = typeof cfg === 'object' ? cfg : {};
        if (relArgs.where) {
          relRows = relRows.filter((rr) => this.matchesFilter(relDef.table, rr, relArgs.where));
        }
        if (relArgs.orderBy) {
          relRows = this.sortRows(relRows, relArgs.orderBy);
        }
        if (typeof relArgs.take === 'number') {
          relRows = relRows.slice(0, relArgs.take);
        }
        if (relDef.type === 'many') {
          out[key] = relRows.map((rr) => this.projectRow(relDef.table, rr, relArgs));
        } else {
          out[key] = relRows[0] ? this.projectRow(relDef.table, relRows[0], relArgs) : null;
        }
      } else if (isSelect && cfg === true) {
        const v = row[key];
        out[key] = v instanceof Date ? new Date(v.getTime()) : v;
      }
    }
    return out;
  }

  checkUnique(table: TableName, candidate: Row, ignoreId?: string) {
    for (const cols of UNIQUE_FIELDS[table] ?? []) {
      const vals = cols.map((c) => candidate[c]);
      if (vals.every((v) => v === null || v === undefined)) continue;
      const conflict = this.tables[table].find(
        (r) => r.id !== ignoreId && cols.every((c) => r[c] === candidate[c] && candidate[c] !== null && candidate[c] !== undefined),
      );
      if (conflict) {
        throw makePrismaErr('P2002', `Unique constraint failed on ${cols.join(', ')}`, cols);
      }
    }
  }

  applyDefaults(table: TableName, data: Row): Row {
    const now = new Date();
    const base: Row = { id: makeId(), ...data };
    if (table !== 'bus_assignments' && table !== 'bus_locations' && table !== 'notifications' && table !== 'boarding_events') {
      base.createdAt = base.createdAt ?? now;
      base.updatedAt = base.updatedAt ?? now;
    }
    if (table === 'users') {
      base.mustChangePassword = base.mustChangePassword ?? false;
      base.isActive = base.isActive ?? true;
      base.username = base.username ?? null;
      base.email = base.email ?? null;
      base.phone = base.phone ?? null;
      base.lastLoginAt = base.lastLoginAt ?? null;
      base.resetTokenHash = base.resetTokenHash ?? null;
      base.resetTokenExpiresAt = base.resetTokenExpiresAt ?? null;
    } else if (table === 'students') {
      base.department = base.department ?? null;
      base.yearOfStudy = base.yearOfStudy ?? null;
    } else if (table === 'teachers') {
      base.department = base.department ?? null;
    } else if (table === 'drivers') {
      base.licenseNumber = base.licenseNumber ?? null;
      base.phone = base.phone ?? null;
    } else if (table === 'buses') {
      base.capacity = base.capacity ?? 45;
      base.isActive = base.isActive ?? true;
      base.registrationPlate = base.registrationPlate ?? null;
      base.currentRouteId = base.currentRouteId ?? null;
    } else if (table === 'routes') {
      base.description = base.description ?? null;
      base.direction = base.direction ?? 'TO_COLLEGE';
      base.colorHex = base.colorHex ?? '#155EEF';
      base.isActive = base.isActive ?? true;
      base.polylineJson = base.polylineJson ?? null;
    } else if (table === 'route_stops') {
      base.landmark = base.landmark ?? null;
      base.expectedOffsetMins = base.expectedOffsetMins ?? null;
    } else if (table === 'bus_assignments') {
      base.isActive = base.isActive ?? true;
      base.assignedAt = base.assignedAt ?? now;
      base.endedAt = base.endedAt ?? null;
    } else if (table === 'trips') {
      base.status = base.status ?? 'SCHEDULED';
      base.isSimulated = base.isSimulated ?? false;
      base.startedAt = base.startedAt ?? null;
      base.pausedAt = base.pausedAt ?? null;
      base.endedAt = base.endedAt ?? null;
      base.lastLat = base.lastLat ?? null;
      base.lastLng = base.lastLng ?? null;
      base.lastSpeedMps = base.lastSpeedMps ?? null;
      base.lastHeading = base.lastHeading ?? null;
      base.lastAccuracyMeters = base.lastAccuracyMeters ?? null;
      base.lastLocationAt = base.lastLocationAt ?? null;
      base.lastSource = base.lastSource ?? null;
      base.passedStopSequence = base.passedStopSequence ?? 0;
      base.currentStopSequence = base.currentStopSequence ?? 0;
    } else if (table === 'bus_locations') {
      base.recordedAt = base.recordedAt ?? now;
      base.source = base.source ?? 'GPS';
      base.speedMps = base.speedMps ?? null;
      base.heading = base.heading ?? null;
      base.accuracyMeters = base.accuracyMeters ?? null;
    } else if (table === 'wait_requests') {
      base.status = base.status ?? 'PENDING';
      base.requestedWaitSeconds = base.requestedWaitSeconds ?? 60;
      base.driverNote = base.driverNote ?? null;
      base.respondedAt = base.respondedAt ?? null;
    } else if (table === 'notifications') {
      base.type = base.type ?? 'SYSTEM';
      base.dataJson = base.dataJson ?? null;
      base.isRead = base.isRead ?? false;
      base.createdAt = base.createdAt ?? now;
    } else if (table === 'boarding_events') {
      base.createdAt = base.createdAt ?? now;
    }
    return base;
  }

  cascadeDelete(table: TableName, id: string) {
    if (table === 'users') {
      for (const s of this.tables.students.filter((r) => r.userId === id)) this.cascadeDelete('students', s.id);
      this.tables.students = this.tables.students.filter((r) => r.userId !== id);
      this.tables.teachers = this.tables.teachers.filter((r) => r.userId !== id);
      for (const d of this.tables.drivers.filter((r) => r.userId === id)) this.cascadeDelete('drivers', d.id);
      this.tables.drivers = this.tables.drivers.filter((r) => r.userId !== id);
      this.tables.notifications = this.tables.notifications.filter((r) => r.userId !== id);
      this.tables.boarding_events = this.tables.boarding_events.filter((r) => r.userId !== id);
    } else if (table === 'students') {
      this.tables.wait_requests = this.tables.wait_requests.filter((r) => r.studentId !== id);
    } else if (table === 'drivers') {
      this.tables.bus_assignments = this.tables.bus_assignments.filter((r) => r.driverId !== id);
      for (const t of this.tables.trips.filter((r) => r.driverId === id)) this.cascadeDelete('trips', t.id);
      this.tables.trips = this.tables.trips.filter((r) => r.driverId !== id);
    } else if (table === 'buses') {
      this.tables.bus_assignments = this.tables.bus_assignments.filter((r) => r.busId !== id);
      for (const t of this.tables.trips.filter((r) => r.busId === id)) this.cascadeDelete('trips', t.id);
      this.tables.trips = this.tables.trips.filter((r) => r.busId !== id);
      this.tables.bus_locations = this.tables.bus_locations.filter((r) => r.busId !== id);
      this.tables.wait_requests = this.tables.wait_requests.filter((r) => r.busId !== id);
    } else if (table === 'routes') {
      for (const b of this.tables.buses) {
        if (b.currentRouteId === id) b.currentRouteId = null;
      }
      for (const s of this.tables.route_stops.filter((r) => r.routeId === id)) this.cascadeDelete('route_stops', s.id);
      this.tables.route_stops = this.tables.route_stops.filter((r) => r.routeId !== id);
      for (const t of this.tables.trips.filter((r) => r.routeId === id)) this.cascadeDelete('trips', t.id);
      this.tables.trips = this.tables.trips.filter((r) => r.routeId !== id);
    } else if (table === 'route_stops') {
      this.tables.wait_requests = this.tables.wait_requests.filter((r) => r.stopId !== id);
      this.tables.boarding_events = this.tables.boarding_events.filter((r) => r.stopId !== id);
    } else if (table === 'trips') {
      this.tables.bus_locations = this.tables.bus_locations.filter((r) => r.tripId !== id);
      this.tables.wait_requests = this.tables.wait_requests.filter((r) => r.tripId !== id);
      this.tables.boarding_events = this.tables.boarding_events.filter((r) => r.tripId !== id);
    }
  }

  insertRow(table: TableName, rawData: Row): Row {
    const cleanData: Row = {};
    const nestedCreates: Array<{ relName: string; def: RelationDef; payload: Row }> = [];

    for (const [k, v] of Object.entries(rawData)) {
      const relDef = RELATIONS[table]?.[k];
      if (relDef && v && typeof v === 'object' && 'create' in v) {
        nestedCreates.push({ relName: k, def: relDef, payload: v.create });
      } else {
        cleanData[k] = v;
      }
    }

    const row = this.applyDefaults(table, cleanData);
    this.checkUnique(table, row);
    this.tables[table].push(row);

    for (const nc of nestedCreates) {
      this.insertRow(nc.def.table, { ...nc.payload, [nc.def.fk]: row.id });
    }
    return row;
  }

  makeDelegate(table: TableName) {
    const store = this;
    return {
      async findUnique(args: any) {
        await store.ensureSeeded();
        const found = store.tables[table].find((r) => store.matchesFilter(table, r, args?.where));
        return found ? store.projectRow(table, found, args) : null;
      },
      async findFirst(args?: any) {
        await store.ensureSeeded();
        let rows = store.tables[table].filter((r) => store.matchesFilter(table, r, args?.where));
        rows = store.sortRows(rows, args?.orderBy);
        return rows[0] ? store.projectRow(table, rows[0], args) : null;
      },
      async findMany(args?: any) {
        await store.ensureSeeded();
        let rows = store.tables[table].filter((r) => store.matchesFilter(table, r, args?.where));
        rows = store.sortRows(rows, args?.orderBy);
        if (typeof args?.take === 'number') rows = rows.slice(0, args.take);
        return rows.map((r) => store.projectRow(table, r, args));
      },
      async create(args: any) {
        await store.ensureSeeded();
        const created = store.insertRow(table, args.data);
        return store.projectRow(table, created, args);
      },
      async createMany(args: any) {
        await store.ensureSeeded();
        const list = Array.isArray(args?.data) ? args.data : [args.data];
        for (const item of list) store.insertRow(table, item);
        return { count: list.length };
      },
      async update(args: any) {
        await store.ensureSeeded();
        const row = store.tables[table].find((r) => store.matchesFilter(table, r, args?.where));
        if (!row) throw makePrismaErr('P2025', `Record not found in ${table}`);
        const candidate = { ...row, ...args.data };
        if ('updatedAt' in row) candidate.updatedAt = new Date();
        store.checkUnique(table, candidate, row.id);
        Object.assign(row, candidate);
        return store.projectRow(table, row, args);
      },
      async updateMany(args: any) {
        await store.ensureSeeded();
        let count = 0;
        for (const row of store.tables[table]) {
          if (store.matchesFilter(table, row, args?.where)) {
            Object.assign(row, args.data);
            if ('updatedAt' in row) row.updatedAt = new Date();
            count++;
          }
        }
        return { count };
      },
      async upsert(args: any) {
        await store.ensureSeeded();
        const existing = store.tables[table].find((r) => store.matchesFilter(table, r, args?.where));
        if (existing) {
          const candidate = { ...existing, ...args.update };
          if ('updatedAt' in existing) candidate.updatedAt = new Date();
          Object.assign(existing, candidate);
          return store.projectRow(table, existing, args);
        }
        const created = store.insertRow(table, args.create);
        return store.projectRow(table, created, args);
      },
      async delete(args: any) {
        await store.ensureSeeded();
        const idx = store.tables[table].findIndex((r) => store.matchesFilter(table, r, args?.where));
        if (idx === -1) throw makePrismaErr('P2025', `Record not found in ${table}`);
        const [removed] = store.tables[table].splice(idx, 1);
        store.cascadeDelete(table, removed.id);
        return store.projectRow(table, removed, args);
      },
      async deleteMany(args?: any) {
        await store.ensureSeeded();
        const toRemove = store.tables[table].filter((r) => store.matchesFilter(table, r, args?.where));
        store.tables[table] = store.tables[table].filter((r) => !toRemove.includes(r));
        for (const r of toRemove) store.cascadeDelete(table, r.id);
        return { count: toRemove.length };
      },
      async count(args?: any) {
        await store.ensureSeeded();
        return store.tables[table].filter((r) => store.matchesFilter(table, r, args?.where)).length;
      },
      async aggregate(args?: any) {
        await store.ensureSeeded();
        const rows = store.tables[table].filter((r) => store.matchesFilter(table, r, args?.where));
        const res: Row = {};
        if (args?._max) {
          const maxObj: Row = {};
          for (const field of Object.keys(args._max)) {
            const vals = rows.map((r) => r[field]).filter((v) => v !== null && v !== undefined);
            maxObj[field] = vals.length > 0 ? Math.max(...vals) : null;
          }
          res._max = maxObj;
        }
        return res;
      },
    };
  }

  async ensureSeeded() {
    if (this.seeded) return;
    if (!this.seedPromise) {
      this.seedPromise = this.runSeed();
    }
    await this.seedPromise;
  }

  private async runSeed() {
    this.seeded = true;
    const [adminHash, studentHash, teacherHash, driverHash] = await Promise.all([
      bcrypt.hash('Admin@1234', 8),
      bcrypt.hash('Student@1234', 8),
      bcrypt.hash('Teacher@1234', 8),
      bcrypt.hash('Driver@1234', 8),
    ]);

    this.insertRow('users', {
      role: 'ADMIN',
      username: 'admin',
      displayName: 'Transport Administrator',
      email: 'admin@campusride.edu',
      phone: '+91 98401 10001',
      passwordHash: adminHash,
      isActive: true,
    });

    const omrTo = this.insertRow('routes', {
      routeCode: 'RT-OMR-TO',
      name: "OMR Express Corridor (To St. Joseph's College)",
      description: "Old Mahabalipuram Road morning inbound route serving SRP Tools, Thoraipakkam, Sholinganallur, and Semmancheri to St. Joseph's College of Engineering.",
      direction: 'TO_COLLEGE',
      colorHex: '#7C3AED',
    });
    const omrFrom = this.insertRow('routes', {
      routeCode: 'RT-OMR-FROM',
      name: "OMR Express Corridor (From St. Joseph's College)",
      description: "Return outbound route from St. Joseph's College of Engineering back to OMR Bus Stand.",
      direction: 'FROM_COLLEGE',
      colorHex: '#0D9488',
    });
    const gstTo = this.insertRow('routes', {
      routeCode: 'RT-GST-TO',
      name: "GST South Corridor (To St. Joseph's College)",
      description: "Grand Southern Trunk Road morning route from Tambaram via Perungalathur, Vandalur, and Guduvanchery to St. Joseph's College of Engineering.",
      direction: 'TO_COLLEGE',
      colorHex: '#5B21B6',
    });

    const addStops = (routeId: string, stops: Array<{ stopName: string; landmark: string; latitude: number; longitude: number; expectedOffsetMins: number }>) => {
      stops.forEach((s, i) => this.insertRow('route_stops', { ...s, routeId, sequenceOrder: i + 1 }));
    };

    addStops(omrTo.id, [
      { stopName: 'OMR Bus Stand', landmark: 'Near SRP Tools Junction', latitude: 12.9788, longitude: 80.2496, expectedOffsetMins: 0 },
      { stopName: 'Thoraipakkam', landmark: 'OMR Toll Plaza Stop', latitude: 12.9416, longitude: 80.2362, expectedOffsetMins: 10 },
      { stopName: 'Sholinganallur', landmark: 'OMR Signal Junction', latitude: 12.9009, longitude: 80.2279, expectedOffsetMins: 20 },
      { stopName: 'Semmancheri', landmark: 'OMR Bus Stop (SH49A Southbound)', latitude: 12.8805, longitude: 80.2269, expectedOffsetMins: 26 },
      { stopName: "St. Joseph's College of Engineering", landmark: 'Main Entrance Gate (OMR, Near St. Antony\'s Hostel)', latitude: 12.87020, longitude: 80.22642, expectedOffsetMins: 30 },
    ]);
    addStops(omrFrom.id, [
      { stopName: "St. Joseph's College of Engineering", landmark: 'Main Entrance Gate (OMR, Near St. Antony\'s Hostel)', latitude: 12.87020, longitude: 80.22642, expectedOffsetMins: 0 },
      { stopName: 'Semmancheri', landmark: 'OMR Bus Stop (SH49A)', latitude: 12.8805, longitude: 80.2269, expectedOffsetMins: 4 },
      { stopName: 'Sholinganallur', landmark: 'OMR Signal Junction', latitude: 12.9009, longitude: 80.2279, expectedOffsetMins: 12 },
      { stopName: 'Thoraipakkam', landmark: 'OMR Toll Plaza Stop', latitude: 12.9416, longitude: 80.2362, expectedOffsetMins: 22 },
      { stopName: 'OMR Bus Stand', landmark: 'Near SRP Tools Junction', latitude: 12.9788, longitude: 80.2496, expectedOffsetMins: 32 },
    ]);
    addStops(gstTo.id, [
      { stopName: 'Tambaram', landmark: 'Tambaram East Bus Stand', latitude: 12.9249, longitude: 80.1275, expectedOffsetMins: 0 },
      { stopName: 'Perungalathur', landmark: 'GST Road Bus Stop', latitude: 12.9052, longitude: 80.0958, expectedOffsetMins: 9 },
      { stopName: 'Vandalur', landmark: 'Near Vandalur Zoo Gate', latitude: 12.8794, longitude: 80.0819, expectedOffsetMins: 16 },
      { stopName: 'Guduvanchery', landmark: 'Guduvanchery Bus Stand', latitude: 12.8442, longitude: 80.0598, expectedOffsetMins: 25 },
      { stopName: "St. Joseph's College of Engineering", landmark: 'Main Entrance Gate (OMR, Near St. Antony\'s Hostel)', latitude: 12.87020, longitude: 80.22642, expectedOffsetMins: 48 },
    ]);

    // Official St. Joseph's College of Engineering morning bus routes catalog (63 routes)
    for (const def of ST_JOSEPH_ROUTES) {
      const route = this.insertRow('routes', {
        routeCode: def.routeCode,
        name: `Route ${def.routeNo} · ${def.startingPoint} → St. Joseph's`,
        description: `Morning pickup route starting from ${def.startingPoint} to St. Joseph's College of Engineering (Arrival 7:15 AM).`,
        direction: 'TO_COLLEGE',
        colorHex: def.colorHex,
      });
      for (const s of def.stops) {
        this.insertRow('route_stops', { ...s, routeId: route.id });
      }
    }

    for (const s of [
      { regNo: 'REG2026001', name: 'Ananya Krishnan', dept: 'Computer Science', year: 3, email: 'ananya.k@campusride.edu' },
      { regNo: 'REG2026002', name: 'Karthik Subramanian', dept: 'Electronics & Comm', year: 2, email: 'karthik.s@campusride.edu' },
      { regNo: 'REG2026003', name: 'Meera Narayanan', dept: 'Information Tech', year: 4, email: 'meera.n@campusride.edu' },
    ]) {
      this.insertRow('users', {
        role: 'STUDENT',
        displayName: s.name,
        email: s.email,
        passwordHash: studentHash,
        student: { create: { registrationNumber: s.regNo, studentName: s.name, department: s.dept, yearOfStudy: s.year } },
      });
    }

    for (const t of [
      { teacherId: 'TCH101', name: 'Dr. Rajeshwari Venkat', dept: 'Computer Science', email: 'rajeshwari.v@campusride.edu' },
      { teacherId: 'TCH102', name: 'Prof. Arvind Mohan', dept: 'Electronics & Comm', email: 'arvind.m@campusride.edu' },
    ]) {
      this.insertRow('users', {
        role: 'TEACHER',
        displayName: t.name,
        email: t.email,
        passwordHash: teacherHash,
        teacher: { create: { teacherId: t.teacherId, teacherName: t.name, department: t.dept } },
      });
    }

    for (const f of [
      { busNumber: 'TN01', busName: 'OMR Express A', plate: 'TN-01-CB-4401', capacity: 48, routeId: omrTo.id, driverName: 'Murugan Selvam', license: 'TN012018004512', phone: '+91 98402 31001', email: 'murugan.s@campusride.edu' },
      { busNumber: 'TN02', busName: 'OMR Express B', plate: 'TN-01-CB-4402', capacity: 48, routeId: omrTo.id, driverName: 'Senthil Kumar', license: 'TN012019008914', phone: '+91 98402 31002', email: 'senthil.k@campusride.edu' },
      { busNumber: 'TN03', busName: 'OMR Return Shuttle', plate: 'TN-01-CB-4403', capacity: 42, routeId: omrFrom.id, driverName: 'Prakash Rajendran', license: 'TN012017003219', phone: '+91 98402 31003', email: 'prakash.r@campusride.edu' },
      { busNumber: 'TN04', busName: 'GST Corridor Liner', plate: 'TN-01-CB-4404', capacity: 52, routeId: gstTo.id, driverName: 'Velu Natarajan', license: 'TN012016001122', phone: '+91 98402 31004', email: 'velu.n@campusride.edu' },
    ]) {
      const bus = this.insertRow('buses', {
        busNumber: f.busNumber,
        busName: f.busName,
        registrationPlate: f.plate,
        capacity: f.capacity,
        currentRouteId: f.routeId,
        isActive: true,
      });
      const user = this.insertRow('users', {
        role: 'DRIVER',
        displayName: f.driverName,
        email: f.email,
        phone: f.phone,
        passwordHash: driverHash,
        driver: { create: { driverName: f.driverName, licenseNumber: f.license, phone: f.phone } },
      });
      const drv = this.tables.drivers.find((d) => d.userId === user.id)!;
      this.insertRow('bus_assignments', { busId: bus.id, driverId: drv.id, isActive: true });
    }
  }
}

export function createMemoryPrismaClient(): any {
  const store = new MemoryStore();
  const client: Record<string, any> = {};
  for (const [modelName, tableName] of Object.entries(MODEL_TO_TABLE)) {
    client[modelName] = store.makeDelegate(tableName);
  }
  client.$transaction = async (arg: any) => {
    await store.ensureSeeded();
    if (Array.isArray(arg)) {
      return Promise.all(arg);
    }
    return arg(client);
  };
  client.$disconnect = async () => {};
  client.$ensureSeeded = () => store.ensureSeeded();
  return client;
}
