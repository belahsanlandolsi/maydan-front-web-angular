// projectlist.component.ts
import { Component, OnInit } from '@angular/core';
import { OrganisationServiceService, Organization } from '../../services/organisation-service.service';
import { Router } from '@angular/router';

@Component({
  selector: 'app-projectlist',
  templateUrl: './projectlist.component.html',
  styleUrls: ['./projectlist.component.css']
})
export class ProjectlistComponent implements OnInit {
  organizations: Organization[] = [];
  loading = false;
  error: string | null = null;
  searchTerm = '';

  constructor(
    private organisationService: OrganisationServiceService,
    private router: Router
  ) {}

  ngOnInit(): void {
    this.loadOrganizations();
  }

  /**
   * Convert incoming createdAt values to ISO strings (or undefined) so they match Organization.createdAt type.
   * Accepts Date, number (timestamp), or string from backend.
   */
  private normalizeCreatedAt(input: any): string | undefined {
    if (input === null || input === undefined || input === '') return undefined;
    // If it's already a Date
    if (input instanceof Date) return input.toISOString();
    // If it's a number (timestamp)
    if (typeof input === 'number') return new Date(input).toISOString();
    // If it's a string, try parsing — if invalid, return undefined
    if (typeof input === 'string') {
      const parsed = new Date(input);
      if (!isNaN(parsed.getTime())) return parsed.toISOString();
      return undefined;
    }
    return undefined;
  }

  loadOrganizations() {
    this.loading = true;
    this.error = null;

    this.organisationService.listForUser().subscribe({
      next: (orgs) => {
        // Map and ensure createdAt is string | undefined to satisfy Organization type
        this.organizations = (orgs || []).map((o: any) => ({
          ...o,
          createdAt: this.normalizeCreatedAt(o?.createdAt)
        })) as Organization[];

        this.loading = false;
      },
      error: (err) => {
        this.loading = false;
        console.error("Failed to load organizations", err);
        this.error = err?.error?.message || err?.message || "Failed to load organizations";
      }
    });
  }

  openOrganization(org: Organization) {
    this.router.navigate(['/home/projectlist'], { queryParams: { orgId: org.id } });
  }

  // kept for possible avatar initials
  getInitials(name?: string): string {
    if (!name) return '—';
    const parts = name.trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0].charAt(0) + parts[1].charAt(0)).toUpperCase();
  }
}
