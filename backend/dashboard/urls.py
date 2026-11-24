"""
URL configuration for dashboard project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/5.0/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.contrib import admin
from django.urls import path
from . import views
from .services.licenses import get_licenses
from .services.reframe import get_reframe
from .services.software_usage import get_module_activity, get_software_usage
from .services.school_usage import get_school_usage
from .services.license_investigation import investigate_jobs


urlpatterns = [
    path("api/reframe/school-usage/", get_school_usage, name="reframe-school-usage"),
    path("api/reframe/module-activity/", get_module_activity, name="reframe-module-activity"),
    path("api/reframe/software-usage/", get_software_usage, name="reframe-software-usage"),
    path("api/reframe/", get_reframe, name="reframe"),
    path("licenses/investigate/", investigate_jobs, name="license-investigation"),
    path("licenses/", get_licenses, name="licenses"),
    path("admin/", admin.site.urls),
    path('fetch-root-accounts/', views.fetch_root_account_from_shim, name='fetch_root_account_from_shim'),
    path('get_partition_stats/<str:cluster>/', views.get_partition_stats, name='get_partition_stats'),
    path('get_squeue/<str:cluster>/<str:account>/', views.get_squeue, name='get_squeue'),
    path('get_active/<str:cluster>/<str:account>/', views.get_active, name='get_active'),
    path('get_my_job_stats/<str:cluster>/<int:jobid>/', views.get_my_job_stats, name='get_my_job_stats'),
    path('get_completed/<str:cluster>/<account>/<starttime>/<endtime>', views.get_completed_jobs, name='get_completed_jobs'),
    path('get_radar/<str:cluster>/<account>/<starttime>/<endtime>', views.get_radar_stats, name='get_radar'),
    path('get_tres/<str:cluster>/<jobid>', views.get_tres, name='get_tres'),
    path('get_seff/<str:cluster>/<jobid>', views.get_seff, name='get_seff'),
    path('get_budget/<str:cluster>/<account>', views.get_budget, name='get_budget'),
    path('get_job_script/<str:index>/<job_id>', views.get_job_script, name='get_job_script'),
    path('get_health/<str:cluster>/', views.get_health, name='get_health'),
]
