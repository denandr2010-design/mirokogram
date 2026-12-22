import { openFeaturePage } from './featurePage';
import { getIsFeatureOn, setFeature, subscribeToFeatures } from './features';
import {
  DEFAULT_TYPING_EFFECTS, startTypingEffects, stopTypingEffects, type TypingEffectsSettings,
} from './typingEffects';

// Some exteraGram plugins keep all their work in compiled Android code. The site does the same work on its own and
// takes the settings from the plugin, see `public/pysdk/_cores.py`.

type NativeCore = 'textAnimation' | 'profile';
type NativeAction = 'start' | 'settings' | 'stop' | 'open';

const activeCores = new Map<NativeCore, string>();
let pluginEffects: TypingEffectsSettings | undefined;

export function initTypingEffects() {
  subscribeToFeatures(updateTypingEffects);
  updateTypingEffects();
}

function updateTypingEffects() {
  if (pluginEffects) {
    startTypingEffects(pluginEffects);
  } else if (getIsFeatureOn('typingMotion')) {
    startTypingEffects({
      ...DEFAULT_TYPING_EFFECTS,
      withCursor: getIsFeatureOn('typingCursor'),
      deleteParticles: getIsFeatureOn('typingDust') ? 5 : 0,
    });
  } else {
    stopTypingEffects();
  }
}

export function handleNativeCore(pluginId: string, core: NativeCore, action: NativeAction, payload: AnyLiteral) {
  if (action === 'stop') {
    stopNativeCores(pluginId);
    return true;
  }

  activeCores.set(core, pluginId);
  if (core === 'textAnimation') {
    if (action === 'start') {
      pluginEffects ||= DEFAULT_TYPING_EFFECTS;
    } else {
      pluginEffects = payload.enabled === false ? undefined : buildEffects(payload);
    }
    updateTypingEffects();
  } else if (core === 'profile') {
    if (action === 'open') {
      openFeaturePage('profile');
    } else if (action === 'start') {
      setFeature('profileLook', true);
    } else {
      setFeature('profileLookInChats', payload.chat_decor !== false);
      setFeature('ownBubbles', payload.chat_bubbles !== false);
      setFeature('profileStill', payload.bake_profile === true);
    }
  }
  return true;
}

export function stopNativeCores(pluginId: string) {
  activeCores.forEach((ownerId, core) => {
    if (ownerId !== pluginId) return;
    activeCores.delete(core);
    if (core === 'textAnimation') {
      pluginEffects = undefined;
      updateTypingEffects();
    } else {
      setFeature('profileLook', false);
    }
  });
}

function buildEffects(values: AnyLiteral): TypingEffectsSettings {
  const getNumber = (key: string, defaultValue: number, max: number) => {
    const value = Number(values[key]);
    return Number.isFinite(value) ? Math.min(Math.max(value, -max), max) : defaultValue;
  };
  return {
    duration: Math.max(getNumber('duration', 300, 5000), 1),
    blurRadius: values.blur_enabled ? getNumber('blur_radius', 10, 40) / 2 : 0,
    slideDistance: values.slide_enabled ? getNumber('slide_dist', 20, 200) / 2 : 0,
    startScale: values.scale_enabled ? getNumber('scale_start', 0, 5) : 1,
    startAngle: values.rotate_enabled ? getNumber('rotate_angle', -15, 360) : 0,
    deleteParticles: values.delete_anim_enabled ? getNumber('particle_count', 5, 50) : 0,
    assembleParticles: values.assemble_anim_enabled ? getNumber('assemble_particle_count', 5, 50) : 0,
    spoilerParticles: values.spoiler_enabled ? getNumber('spoiler_particle_count', 15, 50) : 0,
    spoilerDuration: getNumber('spoiler_duration', 1000, 5000),
    particleSpeed: getNumber('particle_speed', 50, 100),
    particleSize: getNumber('particle_size', 50, 100),
    massDeleteThreshold: values.ignore_mass_delete ? getNumber('mass_delete_threshold', 3, 100) : 100,
    withCursor: Boolean(values.cursor_enabled || values.liquid_cursor_enabled),
    isCursorLiquid: Boolean(values.liquid_cursor_enabled),
    cursorWidth: Math.max(getNumber('cursor_width', 5, 30) / 2, 1),
    cursorSpeed: getNumber('cursor_speed', 25, 100),
    shouldSkipSpaces: values.ignore_spaces !== false,
  };
}
