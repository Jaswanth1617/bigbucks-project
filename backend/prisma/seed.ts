import 'dotenv/config';
import bcrypt from 'bcryptjs';
import { PrismaClient, UserRole } from '@prisma/client';
import { ST_JOSEPH_ROUTES } from '../src/data/stJosephRoutes.js';

const prisma = new PrismaClient();

async function hashPassword(password: string) {
  return bcrypt.hash(password, 10);
}

async function main() {
  console.log('Seeding Smart College Bus Tracking database...');

  // 1. Admin account
  const adminPasswordHash = await hashPassword(process.env.SEED_ADMIN_PASSWORD || 'Admin@1234');
  await prisma.user.upsert({
    where: { username: 'admin' },
    update: {},
    create: {
      role: UserRole.ADMIN,
      username: 'admin',
      displayName: 'Transport Administrator',
      email: 'admin@campusride.edu',
      phone: '+91 98401 10001',
      passwordHash: adminPasswordHash,
      isActive: true,
    },
  });

  // 2. Routes & Stops (real Chennai coordinates -> St. Joseph's College of Engineering)
  const omrToStops = [
    { stopName: 'OMR Bus Stand', landmark: 'Near SRP Tools Junction', latitude: 12.9788, longitude: 80.2496, sequenceOrder: 1, expectedOffsetMins: 0 },
    { stopName: 'Thoraipakkam', landmark: 'OMR Toll Plaza Stop', latitude: 12.9416, longitude: 80.2362, sequenceOrder: 2, expectedOffsetMins: 10 },
    { stopName: 'Sholinganallur', landmark: 'OMR Signal Junction', latitude: 12.9009, longitude: 80.2279, sequenceOrder: 3, expectedOffsetMins: 20 },
    { stopName: 'Semmancheri', landmark: 'OMR Bus Stop (SH49A Southbound)', latitude: 12.8805, longitude: 80.2269, sequenceOrder: 4, expectedOffsetMins: 26 },
    { stopName: "St. Joseph's College of Engineering", landmark: "Main Entrance Gate (OMR, Near St. Antony's Hostel)", latitude: 12.87020, longitude: 80.22642, sequenceOrder: 5, expectedOffsetMins: 30 },
  ];

  const omrFromStops = [
    { stopName: "St. Joseph's College of Engineering", landmark: "Main Entrance Gate (OMR, Near St. Antony's Hostel)", latitude: 12.87020, longitude: 80.22642, sequenceOrder: 1, expectedOffsetMins: 0 },
    { stopName: 'Semmancheri', landmark: 'OMR Bus Stop (SH49A)', latitude: 12.8805, longitude: 80.2269, sequenceOrder: 2, expectedOffsetMins: 4 },
    { stopName: 'Sholinganallur', landmark: 'OMR Signal Junction', latitude: 12.9009, longitude: 80.2279, sequenceOrder: 3, expectedOffsetMins: 12 },
    { stopName: 'Thoraipakkam', landmark: 'OMR Toll Plaza Stop', latitude: 12.9416, longitude: 80.2362, sequenceOrder: 4, expectedOffsetMins: 22 },
    { stopName: 'OMR Bus Stand', landmark: 'Near SRP Tools Junction', latitude: 12.9788, longitude: 80.2496, sequenceOrder: 5, expectedOffsetMins: 32 },
  ];

  const gstToStops = [
    { stopName: 'Tambaram', landmark: 'Tambaram East Bus Stand', latitude: 12.9249, longitude: 80.1275, sequenceOrder: 1, expectedOffsetMins: 0 },
    { stopName: 'Perungalathur', landmark: 'GST Road Bus Stop', latitude: 12.9052, longitude: 80.0958, sequenceOrder: 2, expectedOffsetMins: 9 },
    { stopName: 'Vandalur', landmark: 'Near Vandalur Zoo Gate', latitude: 12.8794, longitude: 80.0819, sequenceOrder: 3, expectedOffsetMins: 16 },
    { stopName: 'Guduvanchery', landmark: 'Guduvanchery Bus Stand', latitude: 12.8442, longitude: 80.0598, sequenceOrder: 4, expectedOffsetMins: 25 },
    { stopName: "St. Joseph's College of Engineering", landmark: "Main Entrance Gate (OMR, Near St. Antony's Hostel)", latitude: 12.87020, longitude: 80.22642, sequenceOrder: 5, expectedOffsetMins: 48 },
  ];

  const upsertRouteWithStops = async (
    routeCode: string,
    name: string,
    description: string,
    direction: string,
    colorHex: string,
    stops: typeof omrToStops,
  ) => {
    const route = await prisma.route.upsert({
      where: { routeCode },
      update: { name, description, direction, colorHex, isActive: true },
      create: {
        routeCode,
        name,
        description,
        direction,
        colorHex,
        isActive: true,
      },
    });

    const existingStops = await prisma.routeStop.count({ where: { routeId: route.id } });
    if (existingStops === 0) {
      await prisma.routeStop.createMany({
        data: stops.map((s) => ({ ...s, routeId: route.id })),
      });
    }
    return route;
  };

  const omrToRoute = await upsertRouteWithStops(
    'RT-OMR-TO',
    "OMR Express Corridor (To St. Joseph's College)",
    "Old Mahabalipuram Road morning inbound route serving SRP Tools, Thoraipakkam, Sholinganallur, and Semmancheri to St. Joseph's College of Engineering.",
    'TO_COLLEGE',
    '#7C3AED',
    omrToStops,
  );

  const omrFromRoute = await upsertRouteWithStops(
    'RT-OMR-FROM',
    "OMR Express Corridor (From St. Joseph's College)",
    "Return outbound route from St. Joseph's College of Engineering back to OMR Bus Stand.",
    'FROM_COLLEGE',
    '#0D9488',
    omrFromStops,
  );

  const gstToRoute = await upsertRouteWithStops(
    'RT-GST-TO',
    "GST South Corridor (To St. Joseph's College)",
    "Grand Southern Trunk Road morning route from Tambaram via Perungalathur, Vandalur, and Guduvanchery to St. Joseph's College of Engineering.",
    'TO_COLLEGE',
    '#5B21B6',
    gstToStops,
  );

  // Official St. Joseph's College of Engineering morning bus routes catalog
  for (const def of ST_JOSEPH_ROUTES) {
    await upsertRouteWithStops(
      def.routeCode,
      `Route ${def.routeNo} · ${def.startingPoint} → St. Joseph's`,
      `Morning pickup route starting from ${def.startingPoint} to St. Joseph's College of Engineering (Arrival 7:15 AM).`,
      'TO_COLLEGE',
      def.colorHex,
      def.stops,
    );
  }

  // 3. Students
  const studentPasswordHash = await hashPassword('Student@1234');
  const studentSeed = [
    { regNo: 'REG2026001', name: 'Ananya Krishnan', dept: 'Computer Science', year: 3, email: 'ananya.k@campusride.edu' },
    { regNo: 'REG2026002', name: 'Karthik Subramanian', dept: 'Electronics & Comm', year: 2, email: 'karthik.s@campusride.edu' },
    { regNo: 'REG2026003', name: 'Meera Narayanan', dept: 'Information Tech', year: 4, email: 'meera.n@campusride.edu' },
  ];

  for (const s of studentSeed) {
    const existing = await prisma.student.findUnique({ where: { registrationNumber: s.regNo } });
    if (!existing) {
      await prisma.user.create({
        data: {
          role: UserRole.STUDENT,
          displayName: s.name,
          email: s.email,
          passwordHash: studentPasswordHash,
          isActive: true,
          student: {
            create: {
              registrationNumber: s.regNo,
              studentName: s.name,
              department: s.dept,
              yearOfStudy: s.year,
            },
          },
        },
      });
    }
  }

  // 4. Teachers
  const teacherPasswordHash = await hashPassword('Teacher@1234');
  const teacherSeed = [
    { teacherId: 'TCH101', name: 'Dr. Rajeshwari Venkat', dept: 'Computer Science', email: 'rajeshwari.v@campusride.edu' },
    { teacherId: 'TCH102', name: 'Prof. Arvind Mohan', dept: 'Electronics & Comm', email: 'arvind.m@campusride.edu' },
  ];

  for (const t of teacherSeed) {
    const existing = await prisma.teacher.findUnique({ where: { teacherId: t.teacherId } });
    if (!existing) {
      await prisma.user.create({
        data: {
          role: UserRole.TEACHER,
          displayName: t.name,
          email: t.email,
          passwordHash: teacherPasswordHash,
          isActive: true,
          teacher: {
            create: {
              teacherId: t.teacherId,
              teacherName: t.name,
              department: t.dept,
            },
          },
        },
      });
    }
  }

  // 5. Buses & Drivers & Assignments
  const driverPasswordHash = await hashPassword('Driver@1234');
  const fleetSeed = [
    {
      busNumber: 'TN01',
      busName: 'OMR Express A',
      plate: 'TN-01-CB-4401',
      capacity: 48,
      routeId: omrToRoute.id,
      driverName: 'Murugan Selvam',
      license: 'TN012018004512',
      phone: '+91 98402 31001',
      email: 'murugan.s@campusride.edu',
    },
    {
      busNumber: 'TN02',
      busName: 'OMR Express B',
      plate: 'TN-01-CB-4402',
      capacity: 48,
      routeId: omrToRoute.id,
      driverName: 'Senthil Kumar',
      license: 'TN012019008914',
      phone: '+91 98402 31002',
      email: 'senthil.k@campusride.edu',
    },
    {
      busNumber: 'TN03',
      busName: 'OMR Return Shuttle',
      plate: 'TN-01-CB-4403',
      capacity: 42,
      routeId: omrFromRoute.id,
      driverName: 'Prakash Rajendran',
      license: 'TN012017003219',
      phone: '+91 98402 31003',
      email: 'prakash.r@campusride.edu',
    },
    {
      busNumber: 'TN04',
      busName: 'GST Corridor Liner',
      plate: 'TN-01-CB-4404',
      capacity: 52,
      routeId: gstToRoute.id,
      driverName: 'Velu Natarajan',
      license: 'TN012016001122',
      phone: '+91 98402 31004',
      email: 'velu.n@campusride.edu',
    },
  ];

  for (const f of fleetSeed) {
    const bus = await prisma.bus.upsert({
      where: { busNumber: f.busNumber },
      update: { busName: f.busName, registrationPlate: f.plate, capacity: f.capacity, currentRouteId: f.routeId, isActive: true },
      create: {
        busNumber: f.busNumber,
        busName: f.busName,
        registrationPlate: f.plate,
        capacity: f.capacity,
        currentRouteId: f.routeId,
        isActive: true,
      },
    });

    const existingAssignment = await prisma.busAssignment.findFirst({
      where: { busId: bus.id, isActive: true },
    });
    if (!existingAssignment) {
      const user = await prisma.user.create({
        data: {
          role: UserRole.DRIVER,
          displayName: f.driverName,
          email: f.email,
          phone: f.phone,
          passwordHash: driverPasswordHash,
          isActive: true,
          driver: {
            create: {
              driverName: f.driverName,
              licenseNumber: f.license,
              phone: f.phone,
            },
          },
        },
        include: { driver: true },
      });

      if (user.driver) {
        await prisma.busAssignment.create({
          data: {
            busId: bus.id,
            driverId: user.driver.id,
            isActive: true,
          },
        });
      }
    }
  }

  console.log('Seed complete!');
  console.log('Demo accounts:');
  console.log('  Admin   : admin / Admin@1234');
  console.log('  Student : REG2026001 / Ananya Krishnan / Student@1234');
  console.log('  Teacher : TCH101 / Dr. Rajeshwari Venkat / Teacher@1234');
  console.log('  Driver  : TN01 / OMR Express A / Driver@1234');
  console.log('  Driver  : TN02 / OMR Express B / Driver@1234');
  console.log('  Driver  : TN03 / OMR Return Shuttle / Driver@1234');
  console.log('  Driver  : TN04 / GST Corridor Liner / Driver@1234');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
