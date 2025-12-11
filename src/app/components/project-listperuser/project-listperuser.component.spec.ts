import { ComponentFixture, TestBed } from '@angular/core/testing';

import { ProjectListperuserComponent } from './project-listperuser.component';

describe('ProjectListperuserComponent', () => {
  let component: ProjectListperuserComponent;
  let fixture: ComponentFixture<ProjectListperuserComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProjectListperuserComponent]
    })
    .compileComponents();

    fixture = TestBed.createComponent(ProjectListperuserComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
