import { Component } from '@angular/core';
import { DialogService } from '../dialog.service';

@Component({
  selector: 'app-dialog',
  templateUrl: './dialog.component.html',
  styleUrl: './dialog.component.css'
})
export class DialogComponent {
  dialog: any;

  constructor(private ds: DialogService) {
    ds.dialog$.subscribe(d => this.dialog = d);
  }

  handleSubmit() {
    const values: any = {};
    this.dialog.fields.forEach((f:any) => values[f.name] = f.value);
    this.ds.submit(values);
  }

  handleCancel() {
    this.ds.close();
  }
}
