# Web emulation of the exteraGram plugins SDK `hook_utils` module. Java reflection is unavailable,
# so lookups return stubs and field access falls back to Python attributes.

from _javaemu import JavaStub


def find_class(class_name):
    from java import jclass
    return jclass(class_name)


def get_private_field(obj, field_name):
    return getattr(obj, field_name, None)


def set_private_field(obj, field_name, new_value):
    try:
        setattr(obj, field_name, new_value)
        return True
    except Exception:
        return False


def java_class(clazz):
    return JavaStub()


def get_method(clazz, method_name, *param_types):
    return None


def get_constructor(clazz, *param_types):
    return None


def get_field(clazz, field_name):
    return None


def get_static_private_field(clazz, field_name):
    return getattr(clazz, field_name, None)


def set_static_private_field(clazz, field_name, new_value):
    return set_private_field(clazz, field_name, new_value)


def __getattr__(name):
    # Helpers of the `java` module, which plugins import from here as well
    if name in ("jarray", "jclass", "jint", "jlong", "jboolean", "jfloat", "cast", "dynamic_proxy"):
        import java
        return getattr(java, name)
    raise AttributeError(name)
