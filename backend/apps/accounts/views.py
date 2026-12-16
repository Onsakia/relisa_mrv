from rest_framework import permissions, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import User
from .serializers import MeSerializer, UserSerializer


class MeView(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(MeSerializer(request.user).data)


class UserViewSet(viewsets.ModelViewSet):
    """Users and roles. Admin only (module=None)."""

    module = None
    queryset = User.objects.select_related("scope_province").order_by("username")
    serializer_class = UserSerializer
    search_fields = ["username", "first_name", "last_name", "email", "organisation"]
    filterset_fields = ["role", "is_active"]
