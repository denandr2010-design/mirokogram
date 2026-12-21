# Web emulation of the exteraGram plugins SDK `plugin_settings` module.

import _web


def get_setting(plugin_id, key, default=None):
    return _web.get_setting(plugin_id, key, default)


def set_setting(plugin_id, key, value):
    _web.set_setting(plugin_id, key, value)


def get_all_settings(plugin_id):
    record = _web.record_for(plugin_id)
    return dict(record.settings) if record else {}


def set_all_settings(plugin_id, settings):
    _web.set_all_settings(plugin_id, settings)


def clear_settings(plugin_id):
    _web.set_all_settings(plugin_id, {})
