// home.component.ts
import { Component, AfterViewInit, OnDestroy, HostListener } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { filter, Subscription } from 'rxjs';

@Component({
  selector: 'app-home',
  templateUrl: './home.component.html',
  styleUrls: ['./home.component.css'],
})
export class HomeComponent implements AfterViewInit, OnDestroy {
  private routerSub!: Subscription;

  // false => visible on desktop by default. On small screens your toggle will hide/show it.
  sidebarCollapsed = false;

  constructor(private router: Router) {}

  ngAfterViewInit(): void {
    // Keep responsive: automatically collapse sidebar on small screens when navigating
    this.routerSub = this.router.events
      .pipe(filter((ev): ev is NavigationEnd => ev instanceof NavigationEnd))
      .subscribe(() => {
        // if on mobile width, close sidebar after navigation (common mobile UX)
        if (window.innerWidth < 1024) {
          this.sidebarCollapsed = true;
        } else {
          // on desktop, keep it visible by default
          this.sidebarCollapsed = false;
        }
      });

    // initial responsive state
    this.setInitialSidebarState();
  }

  ngOnDestroy(): void {
    if (this.routerSub) this.routerSub.unsubscribe();
  }

  onToggleSidebar(): void {
    // toggle sidebar open/closed
    this.sidebarCollapsed = !this.sidebarCollapsed;
  }

  onSidebarClose(): void {
    // method used by child to request close (overlay click or mobile nav item)
    this.sidebarCollapsed = true;
  }

  @HostListener('window:resize')
  onResize(): void {

    this.setInitialSidebarState();
  }

  private setInitialSidebarState(): void {
    this.sidebarCollapsed = window.innerWidth < 1024;
  }
}
