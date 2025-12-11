// src/app/guards/auth.guard.ts
import { Injectable } from '@angular/core';
import {
  CanActivate,
  Router,
  ActivatedRouteSnapshot,
  RouterStateSnapshot
} from '@angular/router';
import { AuthserviceService } from '../services/authservice.service';

@Injectable({
  providedIn: 'root'
})
export class AuthGuard implements CanActivate {
  private publicPaths = ['/', '/register', '/forgetpassword','/resetpassword'];

  constructor(private auth: AuthserviceService, private router: Router) {}

  canActivate(route: ActivatedRouteSnapshot, state: RouterStateSnapshot): boolean {
    const targetUrl = state.url || '/';

    const loggedIn = !!this.auth.isLoggedIn();
    if (loggedIn && this.isPublicPath(targetUrl)) {
      const user = this.auth.getUser();
      const role = (user?.role ? String(user.role) : '').toUpperCase();

      if (role === 'MANAGER') {
        this.router.navigateByUrl('/home/organisationlist');
      } else if (role === 'USER') {
        this.router.navigateByUrl('/home/ListeMyOrganazation');
      } else {
        this.router.navigateByUrl('/home');
      }
      return false;
    }

    if (!loggedIn && !this.isPublicPath(targetUrl)) {
      this.router.navigate([''], { queryParams: { returnUrl: targetUrl } });
      return false;
    }

    const allowedRoles = route.data['roles'] as string[] | undefined;
    if (!allowedRoles || allowedRoles.length === 0) {
      return true;
    }

    const user = this.auth.getUser();
    const role = user?.role ? String(user.role).toUpperCase() : undefined;
    if (role && allowedRoles.map(r => r.toUpperCase()).includes(role)) {
      return true;
    }
    this.router.navigateByUrl('/home');
    return false;
  }

  private isPublicPath(url: string): boolean {
    const path = url.split('?')[0].split('#')[0] || '/';
    return this.publicPaths.includes(path);
  }
}
