/** Optional heavy work shares one frame. Pending work belongs to the producer,
 * which clears it only after a successful update (so lower-priority work can wait).
 * Requests must be gathered after the frame's renderer.info.reset(). */
export type HeavyTask = 'ibl' | 'shadow' | 'mirror' | 'none';
export interface FrameRequests { ibl?:boolean; shadow?:boolean; mirror?:boolean }
export interface FramePlan {
  task: HeavyTask;
  skipFoam: boolean;
  skipBloom: boolean;
  skipRays: boolean;
}
export class FrameBudget {
  choose(requests: FrameRequests): FramePlan {
    const task: HeavyTask = requests.ibl ? 'ibl' : requests.shadow ? 'shadow' : requests.mirror ? 'mirror' : 'none';
    const skip = task === 'ibl';
    return {task, skipFoam:skip, skipBloom:skip, skipRays:skip};
  }
}
/** Pure version for callers with no persistent scheduler. */
export const chooseFrameTask=(requests:FrameRequests):FramePlan=>new FrameBudget().choose(requests);
