from rest_framework import serializers

from .models import User
from .permissions import READ, WRITE


class UserSerializer(serializers.ModelSerializer):
    scope_province_code = serializers.CharField(source="scope_province.code", read_only=True, default=None)
    password = serializers.CharField(write_only=True, required=False, min_length=8)

    class Meta:
        model = User
        fields = [
            "id", "username", "first_name", "last_name", "email", "role", "organisation",
            "scope_province", "scope_province_code", "is_active", "last_login", "password",
        ]
        read_only_fields = ["last_login"]

    def create(self, validated):
        pw = validated.pop("password", None)
        user = User(**validated)
        if pw:
            user.set_password(pw)
        else:
            user.set_unusable_password()
        user.save()
        return user

    def update(self, instance, validated):
        pw = validated.pop("password", None)
        for k, v in validated.items():
            setattr(instance, k, v)
        if pw:
            instance.set_password(pw)
        instance.save()
        return instance


class MeSerializer(serializers.ModelSerializer):
    role = serializers.CharField(source="effective_role")
    can_read = serializers.SerializerMethodField()
    can_write = serializers.SerializerMethodField()
    scope_province_code = serializers.CharField(source="scope_province.code", read_only=True, default=None)

    class Meta:
        model = User
        fields = ["id", "username", "first_name", "last_name", "email", "role", "scope_province_code", "can_read", "can_write"]

    def _list(self, table, obj):
        v = table.get(obj.effective_role, set())
        return ["*"] if v == "*" else sorted(v)

    def get_can_read(self, obj):
        return self._list(READ, obj)

    def get_can_write(self, obj):
        return self._list(WRITE, obj)
