import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';

import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { HttpClientModule, HTTP_INTERCEPTORS } from '@angular/common/http';

import { AppComponent } from './app.component';

import { LoginComponent } from './components/login/login.component';
import { RegisterComponentComponent } from './components/register-component/register-component.component';
import { ForgetPasswordComponent } from './components/forget-password/forget-password.component';
import { HomeComponent } from './components/home/home.component';
import { NavbarComponent } from './components/navbar/navbar.component';
import { SidebarComponent } from './components/sidebar/sidebar.component';
import { ProjectlistComponent } from './components/projectlist/projectlist.component';
import { UpdateprofileComponent } from './components/updateprofile/updateprofile.component';
import { CreatenoteComponent } from './components/createnote/createnote.component';

import { AuthInterceptor } from './interceptors/auth.interceptor';
import { ReactiveFormsModule } from '@angular/forms';
import { ToastcontainerComponent } from './shared/toastcontainer/toastcontainer.component';
import { OrganisationlistComponent } from './components/organisationlist/organisationlist.component';
import { AuthGuard } from './guards/auth.guard';
import { ProjectListperuserComponent } from './components/project-listperuser/project-listperuser.component';
import { QuillModule } from 'ngx-quill';
import { ResetpasswordComponent } from './components/resetpassword/resetpassword.component';
import { PreviousNotesComponent } from './components/previous-notes/previous-notes.component';
import { DialogComponent } from './shared/dialog/dialog.component';
import { ProjectNotesComponent } from './components/project-notes/project-notes.component';
import { ProjectOverviewComponent } from './components/project-overview/project-overview.component';
import { ProjectCommentsComponent } from './components/project-comments/project-comments.component';
import { ReportsComponent } from './components/reports/reports.component';
import { DashboardadminComponent } from './components/dashboardadmin/dashboardadmin.component';
import { ReportdetailsComponent } from './components/reportdetails/reportdetails.component';
import { UsersListComponent } from './components/users-list/users-list.component';
import { AiComponent } from './components/ai/ai.component';


@NgModule({
  declarations: [
    AppComponent,
    LoginComponent,
    RegisterComponentComponent,
    ForgetPasswordComponent,
    HomeComponent,
    NavbarComponent,
    SidebarComponent,
    ProjectlistComponent,
    UpdateprofileComponent,
    CreatenoteComponent ,
     OrganisationlistComponent,ProjectListperuserComponent,
     ResetpasswordComponent,
     PreviousNotesComponent , ToastcontainerComponent,
   DialogComponent , ProjectNotesComponent,
   ProjectOverviewComponent , ProjectCommentsComponent , ReportsComponent , DashboardadminComponent , ReportdetailsComponent,
   UsersListComponent ,AiComponent,

  ],
  imports: [
    BrowserModule,
    FormsModule,

    HttpClientModule,
    RouterModule.forRoot([
      { path: '', component: LoginComponent, canActivate: [AuthGuard] },
      { path: 'register', component: RegisterComponentComponent, canActivate: [AuthGuard] },
      { path: 'forgetpassword', component: ForgetPasswordComponent, canActivate: [AuthGuard] },
      { path: 'resetpassword', component: ResetpasswordComponent, canActivate: [AuthGuard] },

      {
        path: 'home',
        component: HomeComponent,
        canActivate: [AuthGuard],
        children: [
          { path: 'ListeMyOrganazation', component: ProjectlistComponent },
          { path: 'updateprofile', component: UpdateprofileComponent },
          { path: 'organisationlist', component: OrganisationlistComponent },
          { path: 'projectlist', component: ProjectListperuserComponent },
          {path:'reports',component:ReportsComponent} ,
          {path:'dashboard',component:DashboardadminComponent} ,
          { path: 'reports/:id', component: ReportdetailsComponent },
          { path: 'UsersList', component: UsersListComponent },
          {path:'aisevice',component:AiComponent} ,
          { path: 'ListeMyOrganazation', component: ProjectlistComponent },
    { path: 'updateprofile', component: UpdateprofileComponent },
    { path: 'organisationlist', component: OrganisationlistComponent },

          {
            path: 'project-notes/:projectId',
            component: ProjectNotesComponent,
            children: [
              { path: '', redirectTo: 'overview', pathMatch: 'full' },
              { path: 'overview', component: ProjectOverviewComponent },
              { path: 'create', component: CreatenoteComponent } ,
              { path: 'previous', component: PreviousNotesComponent } ,
              { path: 'comments', component: ProjectCommentsComponent }
            ]
          }
        ]
      },
      { path: '**', redirectTo: '', pathMatch: 'full' }
    ]) ,
    ReactiveFormsModule,
    QuillModule.forRoot(),

],
  providers: [

    { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true }
  ],
  bootstrap: [AppComponent]
})
export class AppModule {}
