import type Database from 'better-sqlite3';
import type { Event } from '../models/event';
import { EventRepository } from '../repositories/eventRepository';
import { seedAdminFromEnv, type AdminSeedResult } from './adminSeedService';

interface DemoEventSpec {
  eventCode: string;
  name: string;
  venue: string;
  category: string;
  daysFromNow: number;
  hourUtc: number;
  minuteUtc: number;
  ticketPrice: number;
  availableSeats: number;
}

const DEMO_EVENT_SPECS: DemoEventSpec[] = [
  {
    eventCode: 'DEMO-MUS-01',
    name: 'Midnight Raga & Indie Strings',
    venue: 'Chowdiah Memorial Hall, Bengaluru',
    category: 'Music',
    daysFromNow: 3,
    hourUtc: 13,
    minuteUtc: 30,
    ticketPrice: 79900,
    availableSeats: 65,
  },
  {
    eventCode: 'DEMO-TECH-01',
    name: 'Distributed Systems & SQLiteConf',
    venue: 'NIMHANS Convention Centre, Bengaluru',
    category: 'Technology',
    daysFromNow: 5,
    hourUtc: 4,
    minuteUtc: 0,
    ticketPrice: 249900,
    availableSeats: 120,
  },
  {
    eventCode: 'DEMO-SPT-01',
    name: 'Bengaluru Twilight 10K Run',
    venue: 'Cubbon Park Gate 2, Bengaluru',
    category: 'Sports',
    daysFromNow: 7,
    hourUtc: 12,
    minuteUtc: 0,
    ticketPrice: 59900,
    availableSeats: 0,
  },
  {
    eventCode: 'DEMO-THT-01',
    name: 'The Glass Stage — Contemporary Play',
    venue: 'Ranga Shankara, Bengaluru',
    category: 'Theatre',
    daysFromNow: 9,
    hourUtc: 14,
    minuteUtc: 0,
    ticketPrice: 45000,
    availableSeats: 38,
  },
  {
    eventCode: 'DEMO-WRK-01',
    name: 'Hands-on TypeScript & TDD Clinic',
    venue: 'Indiranagar CoWork Hub, Bengaluru',
    category: 'Workshops',
    daysFromNow: 11,
    hourUtc: 5,
    minuteUtc: 30,
    ticketPrice: 0,
    availableSeats: 25,
  },
  {
    eventCode: 'DEMO-BIZ-01',
    name: 'SaaS Founders & Product Circle',
    venue: 'Koramangala Startup Atrium, Bengaluru',
    category: 'Business',
    daysFromNow: 14,
    hourUtc: 11,
    minuteUtc: 30,
    ticketPrice: 149900,
    availableSeats: 50,
  },
  {
    eventCode: 'DEMO-MUS-02',
    name: 'Acoustic Courtyard Sessions',
    venue: 'Phoenix Courtyard, Pune',
    category: 'Music',
    daysFromNow: 16,
    hourUtc: 13,
    minuteUtc: 0,
    ticketPrice: 64900,
    availableSeats: 80,
  },
  {
    eventCode: 'DEMO-TECH-02',
    name: 'Frontend Architecture Meetup',
    venue: 'HITEC Innovation Arena, Hyderabad',
    category: 'Technology',
    daysFromNow: 19,
    hourUtc: 12,
    minuteUtc: 30,
    ticketPrice: 29900,
    availableSeats: 95,
  },
  {
    eventCode: 'DEMO-SPT-02',
    name: 'Corporate Badminton Invitational',
    venue: 'Padukone Sports Complex, Bengaluru',
    category: 'Sports',
    daysFromNow: 22,
    hourUtc: 4,
    minuteUtc: 30,
    ticketPrice: 35000,
    availableSeats: 44,
  },
  {
    eventCode: 'DEMO-WRK-02',
    name: 'Ceramic & Wheel Pottery Intensive',
    venue: 'Bandra Craft Loft, Mumbai',
    category: 'Workshops',
    daysFromNow: 25,
    hourUtc: 10,
    minuteUtc: 0,
    ticketPrice: 119900,
    availableSeats: 14,
  },
  {
    eventCode: 'DEMO-THT-02',
    name: 'Monsoon Improv & Standup Showcase',
    venue: 'Habitat Comedy Studio, Mumbai',
    category: 'Theatre',
    daysFromNow: 28,
    hourUtc: 14,
    minuteUtc: 30,
    ticketPrice: 49900,
    availableSeats: 70,
  },
];

function computeRelativeUtcIso(baseDate: Date, daysFromNow: number, hourUtc: number, minuteUtc: number): string {
  const target = new Date(
    Date.UTC(
      baseDate.getUTCFullYear(),
      baseDate.getUTCMonth(),
      baseDate.getUTCDate() + daysFromNow,
      hourUtc,
      minuteUtc,
      0,
      0
    )
  );
  return target.toISOString();
}

export interface DemoSeedResult {
  adminResult: AdminSeedResult | null;
  createdEvents: Event[];
  skippedEventCodes: string[];
}

export async function seedDemoData(
  db: Database.Database,
  now: () => Date = () => new Date()
): Promise<DemoSeedResult> {
  let adminResult: AdminSeedResult | null = null;
  if (
    process.env.ADMIN_NAME &&
    process.env.ADMIN_EMAIL &&
    process.env.ADMIN_PASSWORD
  ) {
    adminResult = await seedAdminFromEnv(db);
  }

  const eventRepository = new EventRepository(db);
  const baseDate = now();
  const createdEvents: Event[] = [];
  const skippedEventCodes: string[] = [];

  for (const spec of DEMO_EVENT_SPECS) {
    const existing = eventRepository.findByEventCode(spec.eventCode);
    if (existing) {
      skippedEventCodes.push(spec.eventCode);
      continue;
    }

    const created = eventRepository.create({
      eventCode: spec.eventCode,
      name: spec.name,
      venue: spec.venue,
      category: spec.category,
      eventDatetime: computeRelativeUtcIso(baseDate, spec.daysFromNow, spec.hourUtc, spec.minuteUtc),
      ticketPrice: spec.ticketPrice,
      availableSeats: spec.availableSeats,
    });
    createdEvents.push(created);
  }

  return {
    adminResult,
    createdEvents,
    skippedEventCodes,
  };
}
