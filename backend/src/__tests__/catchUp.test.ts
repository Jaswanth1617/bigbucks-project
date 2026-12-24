import { describe, it, expect } from 'vitest';
import { selectBestCatchUpStop } from '../services/catchUpService.js';

describe('Smart Catch-Up Boarding Point Selector', () => {
  it('skips Thiruvottiyur Market (Bus 5m vs Student 10m -> TOO_LATE) and recommends Raja Kadai (Bus 12m vs Student 8m -> CAN_CATCH)', () => {
    const result = selectBestCatchUpStop([
      {
        stop: { id: 'tm', stopName: 'Thiruvottiyur Market', landmark: null, sequenceOrder: 3, latitude: 13.1604, longitude: 80.3025 },
        busEtaSeconds: 300, // 5 min
        studentEtaSeconds: 600, // 10 min
        studentDistanceMeters: 800,
      },
      {
        stop: { id: 'th', stopName: 'Thearadi', landmark: null, sequenceOrder: 4, latitude: 13.1538, longitude: 80.3010 },
        busEtaSeconds: 420, // 7 min
        studentEtaSeconds: 540, // 9 min
        studentDistanceMeters: 720,
      },
      {
        stop: { id: 'rk', stopName: 'Raja Kadai', landmark: null, sequenceOrder: 5, latitude: 13.1485, longitude: 80.2990 },
        busEtaSeconds: 720, // 12 min
        studentEtaSeconds: 480, // 8 min
        studentDistanceMeters: 640,
      },
    ]);

    expect(result.evaluated[0].catchStatus).toBe('TOO_LATE');
    expect(result.evaluated[0].marginSeconds).toBe(-300);

    expect(result.recommended?.stopName).toBe('Raja Kadai');
    expect(result.recommended?.catchStatus).toBe('CAN_CATCH');
    expect(result.recommended?.marginSeconds).toBe(240);
  });

  it('enables "Arrive in 2 mins" flag when student walking ETA is <= 150s', () => {
    const result = selectBestCatchUpStop([
      {
        stop: { id: 'vs', stopName: 'Vellanchetty School', landmark: null, sequenceOrder: 2, latitude: 13.1680, longitude: 80.3038 },
        busEtaSeconds: 180,
        studentEtaSeconds: 110, // ~1.8 min walk
        studentDistanceMeters: 148,
      },
    ]);
    expect(result.recommended?.canRequestArriveIn2Min).toBe(true);
  });
});
