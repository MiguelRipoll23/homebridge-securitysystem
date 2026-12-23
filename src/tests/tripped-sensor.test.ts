import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { SENSOR_PULSE_MS } from '../constants/homekit-constant.js';
import { SensorHandler } from '../handlers/sensor-handler.js';
import { StateHandler } from '../handlers/state-handler.js';
import { TripHandler } from '../handlers/trip-handler.js';
import { EventBusService } from '../services/event-bus-service.js';
import { TimerManager } from '../timers/timer-manager.js';
import { EventType } from '../types/event-type.js';
import { OriginType } from '../types/origin-type.js';
import { SecurityState } from '../types/security-state-type.js';

function makeService() {
  const characteristic = { value: false as unknown, updateValue: (value: unknown) => {
    characteristic.value = value;
  } };
  const service = {
    getCharacteristic: () => characteristic,
    setCharacteristic: () => service,
    updateCharacteristic: (_type: unknown, value: unknown) => {
      characteristic.value = value;
      return service;
    },
  };
  return service;
}

function makeSystem(trippedMotionSensorSeconds: number, triggerSeconds: number) {
  const created = new Map<string, ReturnType<typeof makeService>>();
  const services = new Proxy({} as any, {
    get: (_target, key: string) => {
      if (key.startsWith('custom')) {
        return [];
      }
      if (!created.has(key)) {
        created.set(key, makeService());
      }
      return created.get(key);
    },
  });
  const characteristic = { On: 'On', MotionDetected: 'MotionDetected' } as any;
  const log = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } as any;
  const state = {
    currentState: SecurityState.AWAY,
    targetState: SecurityState.AWAY,
    isArming: false,
    isTripping: false,
    isKnocked: false,
    availableTargetStates: [SecurityState.AWAY, SecurityState.OFF],
  } as any;
  const options = {
    trippedMotionSensor: true,
    trippedMotionSensorSeconds,
    triggerSeconds,
    resetMinutes: 10,
    homeTriggerSeconds: null,
    awayTriggerSeconds: null,
    nightTriggerSeconds: null,
    modeAwayExtendedSwitchTriggerSeconds: null,
  } as any;
  const bus = new EventBusService();
  const timers = new TimerManager(log);
  const sensorHandler = new SensorHandler(services, characteristic, log);
  const tripHandler = new TripHandler(services, state, options, characteristic, log, bus, sensorHandler, timers);
  const isDetected = () => services.trippedMotionSensorService
    .getCharacteristic(characteristic.MotionDetected).value;
  const stateHandler = new StateHandler(
    services, state, options, characteristic, log, bus, { save: vi.fn() } as any, timers, sensorHandler,
  );
  bus.on(EventType.TRIGGER_FIRED, ({ origin }) => {
    stateHandler.setCurrentState(SecurityState.TRIGGERED, origin);
  });

  return {
    state,
    isDetected,
    disarm: () => stateHandler.updateTargetState(SecurityState.OFF, OriginType.INTERNAL, 0),
    arm: () => stateHandler.updateTargetState(SecurityState.AWAY, OriginType.INTERNAL, 0),
    trip: () => tripHandler.updateTripSwitch(true, OriginType.REGULAR_SWITCH, false),
  };
}

describe('tripped motion sensor when the alarm fires', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([0, 5])('stays on for one pulse with no trigger delay (rate %is)', (seconds) => {
    const system = makeSystem(seconds, 0);

    system.trip();
    vi.advanceTimersByTime(SENSOR_PULSE_MS - 1);

    expect(system.state.currentState).toBe(SecurityState.TRIGGERED);
    expect(system.isDetected()).toBe(true);

    vi.advanceTimersByTime(1);
    expect(system.isDetected()).toBe(false);

    vi.advanceTimersByTime(60_000);
    expect(system.isDetected()).toBe(false);
  });

  it('turns a steady sensor off after the trigger delay', () => {
    const system = makeSystem(0, 30);

    system.trip();
    vi.advanceTimersByTime(29_999);
    expect(system.isDetected()).toBe(true);

    vi.advanceTimersByTime(1);
    expect(system.state.currentState).toBe(SecurityState.TRIGGERED);

    vi.advanceTimersByTime(SENSOR_PULSE_MS - 1);
    expect(system.isDetected()).toBe(true);

    vi.advanceTimersByTime(1);
    expect(system.isDetected()).toBe(false);
  });

  it('is not turned off by the release of an earlier alarm', () => {
    const system = makeSystem(0, 30);

    system.trip();
    vi.advanceTimersByTime(30_000);
    system.disarm();
    system.arm();
    system.trip();
    vi.advanceTimersByTime(SENSOR_PULSE_MS);

    expect(system.isDetected()).toBe(true);
  });
});
