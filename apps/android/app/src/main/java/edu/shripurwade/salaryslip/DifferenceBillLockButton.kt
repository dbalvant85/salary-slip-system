package edu.shripurwade.salaryslip

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color

@Composable
fun DifferenceBillLockButton(enabled:Boolean,onLock:()->Unit){
    var confirm by remember{mutableStateOf(false)}
    Button(onClick={confirm=true},enabled=enabled,colors=ButtonDefaults.buttonColors(
        containerColor=Color(0xFFD8B45A),contentColor=Color(0xFF101D3A))){
        Text("Final Lock")
    }
    if(confirm){
        AlertDialog(
            onDismissRequest={confirm=false},
            title={Text("Final Lock पुष्टी")},
            text={Text("हे Difference Bill अंतिमरीत्या लॉक करायचे आहे का? लॉक केल्यानंतर हा snapshot बदलता येणार नाही.")},
            confirmButton={TextButton(onClick={confirm=false;onLock()}){Text("Final Lock")}},
            dismissButton={TextButton(onClick={confirm=false}){Text("Cancel")}}
        )
    }
}
