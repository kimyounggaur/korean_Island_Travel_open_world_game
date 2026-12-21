// Only the two G-4 candidate stories have a separate fictional training mode.
// Keep this as a small eager module; the 3D simulation is imported only on entry.
import { enableGimpoObservation } from '../data/neighbors';
import type { TrainingId } from './training';

export const enableGimpoTraining = enableGimpoObservation && import.meta.env?.VITE_GIMPO_TRAINING !== '0';

export function canEnterGimpoTraining(id: string, enabled = enableGimpoTraining): id is TrainingId {
  return enabled && (id === 'gp-buraedo' || id === 'gp-baengmado');
}
