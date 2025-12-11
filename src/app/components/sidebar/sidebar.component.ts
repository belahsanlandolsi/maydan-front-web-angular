// src/app/components/sidebar/sidebar.component.ts
import { Component, OnDestroy, OnInit, Input, Output, EventEmitter } from '@angular/core';
import { Subscription } from 'rxjs';
import { Router } from '@angular/router';
import { AuthserviceService } from '../../services/authservice.service';

@Component({
  selector: 'app-sidebar',
  templateUrl: './sidebar.component.html',
  styleUrls: ['./sidebar.component.css']
})
export class SidebarComponent implements OnInit, OnDestroy {
  isManager = false;
  isUser = false;
  isAdmin= false;

  private sub: Subscription | null = null;

  @Input() collapsed = true;
  @Output() close = new EventEmitter<void>();

  constructor(
    private auth: AuthserviceService,
    private router: Router
  ) {}

  ngOnInit(): void {
    try {
      const maybeObs =
        (this.auth as any).user$ ??
        (this.auth as any).currentUser$ ??
        (this.auth as any).authState$ ??
        null;

      if (maybeObs && typeof maybeObs.subscribe === 'function') {
        this.sub = maybeObs.subscribe((u: any) => {
          this.applyRoleFrom(u);
        }, () => {
          this.applyRoleFromSync();
        });
        return;
      }
    } catch (e) {}

    this.applyRoleFromSync();
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    this.sub = null;
  }

  private applyRoleFrom(u: any | null | undefined): void {
    const role = this.extractRole(u);
    this.setFlags(role);
  }

  private applyRoleFromSync(): void {
    try {
      const tokenUser = (this.auth as any).getUser ? (this.auth as any).getUser() : null;
      const role = this.extractRole(tokenUser);
      this.setFlags(role);
    } catch (e) {
      this.setFlags(null);
    }
  }

  private extractRole(u: any): string | null {
    if (!u) return null;
    let role: any = null;
    if (typeof u === 'string') role = u;
    else if (u.role) role = u.role;
    else if (u.user && u.user.role) role = u.user.role;
    else if (u?.roles && Array.isArray(u.roles) && u.roles.length) role = u.roles[0];
    else if (u?.payload?.role) role = u.payload.role;
    else if (u?.data?.role) role = u.data.role;
    else if (u?.userId && u?.role) role = u.role;

    if (!role && typeof u === 'object') {
      const keys = Object.keys(u);
      for (const k of keys) {
        if (k.toLowerCase().includes('role')) {
          role = (u as any)[k];
          break;
        }
      }
    }

    return role ? String(role).toUpperCase() : null;
  }

  private setFlags(role: string | null): void {
    this.isManager = role === 'MANAGER';
    this.isUser = role === 'USER';
    this.isAdmin = role === 'ADMIN';
  }

  goToOrganisationListForManager(): void {
    this.router.navigate(['/home/organisationlist']).catch(() => {});
    if (window.innerWidth < 1024) this.close.emit();
  }
  goToDashboard(){
    this.router.navigate(['/home/dashboard']).catch(() => {});
    if (window.innerWidth < 1024) this.close.emit();
  }
  goTouserslist(){
    this.router.navigate(['/home/UsersList']).catch(() => {});
    if (window.innerWidth < 1024) this.close.emit();
  }
  goToOrganisationListForUser(): void {
    this.router.navigate(['/home/ListeMyOrganazation']).catch(() => {});
    if (window.innerWidth < 1024) this.close.emit();
  }

  goToReports(): void {
    this.router.navigate(['/home/reports']).catch(() => {});
    if (window.innerWidth < 1024) this.close.emit();
  }

  goToAiService(): void {
    this.router.navigate(['/home/aisevice']).catch(() => {});
    if (window.innerWidth < 1024) this.close.emit();
  }
  closeSidebar(): void {
    if (window.innerWidth < 1024) this.close.emit();
  }

  /**
   * Returns true if the given route string is included in the current URL.
   * Used in template to apply active highlight styles.
   */
  isActive(route: string): boolean {
    return this.router.url.toLowerCase().includes(route.toLowerCase());
  }
}
