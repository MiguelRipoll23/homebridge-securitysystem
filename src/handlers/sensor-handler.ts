import type { Logging, Service } from 'homebridge';
import { SENSOR_PULSE_MS } from '../constants/homekit-constant.js';
import type { ServiceRegistry } from '../interfaces/service-registry-interface.js';
import type { CharacteristicConstructor } from '../interfaces/hap-types-interface.js';

/** Manages all motion sensor characteristic updates. */
export class SensorHandler {
  private trippedReleaseTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly services: ServiceRegistry,
    private readonly Characteristic: CharacteristicConstructor,
    private readonly log: Logging,
  ) {}

  // ── Arming sensor ──────────────────────────────────────────────────────────

  updateArmingMotionSensor(value: boolean): void {
    this.services.armingMotionSensorService.updateCharacteristic(
      this.Characteristic.MotionDetected,
      value,
    );
  }

  resetArmingMotionSensor(): void {
    const current = this.services.armingMotionSensorService
      .getCharacteristic(this.Characteristic.MotionDetected).value;

    if (current) {
      this.services.armingMotionSensorService.updateCharacteristic(
        this.Characteristic.MotionDetected,
        false,
      );
    }
  }

  // ── Tripped sensor ─────────────────────────────────────────────────────────

  pulseTrippedMotionSensor(): void {
    this.setTrippedMotionSensor(true);
    this.scheduleReset(this.services.trippedMotionSensorService);
  }

  setTrippedMotionSensor(value: boolean): void {
    clearTimeout(this.trippedReleaseTimer);
    this.services.trippedMotionSensorService.updateCharacteristic(
      this.Characteristic.MotionDetected,
      value,
    );
  }

  resetTrippedMotionSensor(): void {
    clearTimeout(this.trippedReleaseTimer);
    const char = this.services.trippedMotionSensorService
      .getCharacteristic(this.Characteristic.MotionDetected);
    if (char.value) {
      char.updateValue(false);
    }
  }

  /**
   * Turns the sensor off one pulse length from now. Used when the alarm fires:
   * with no trigger delay an immediate reset would follow the activation so
   * closely that HomeKit never sees it.
   */
  releaseTrippedMotionSensor(): void {
    clearTimeout(this.trippedReleaseTimer);
    this.trippedReleaseTimer = setTimeout(() => this.resetTrippedMotionSensor(), SENSOR_PULSE_MS);
  }

  // ── Reset sensor ───────────────────────────────────────────────────────────

  pulseResetMotionSensor(): void {
    this.services.triggeredResetMotionSensorService.updateCharacteristic(
      this.Characteristic.MotionDetected,
      true,
    );
    this.scheduleReset(this.services.triggeredResetMotionSensorService);
    this.log.debug('Reset sensor (Triggered)');
  }

  // ── Private helpers ────────────────────────────────────────────────────────

  private scheduleReset(service: Service): void {
    setTimeout(() => {
      service.updateCharacteristic(this.Characteristic.MotionDetected, false);
    }, SENSOR_PULSE_MS);
  }
}
