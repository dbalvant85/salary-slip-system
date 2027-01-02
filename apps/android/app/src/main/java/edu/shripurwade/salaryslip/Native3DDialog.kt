package edu.shripurwade.salaryslip

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties

private val DialogNavy = Color(0xFF17233F)
private val DialogGold = Color(0xFFD8B45A)

@Composable
fun Native3DConfirmDialog(
    title: String,
    message: String,
    icon: String = "!",
    confirmLabel: String = "होय, पुढे जा",
    cancelLabel: String = "रद्द करा",
    destructive: Boolean = false,
    confirmEnabled: Boolean = true,
    dismissOnBackPress: Boolean = true,
    onDismiss: () -> Unit,
    onConfirm: () -> Unit
) {
    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            dismissOnBackPress = dismissOnBackPress,
            dismissOnClickOutside = false
        )
    ) {
        val shape = RoundedCornerShape(26.dp)
        Column(
            modifier = Modifier
                .fillMaxWidth(0.92f)
                .shadow(24.dp, shape)
                .clip(shape)
                .background(Brush.verticalGradient(listOf(Color(0xFFFFFEFA), Color(0xFFEAF0F8))))
                .border(2.dp, DialogGold, shape)
                .padding(horizontal = 20.dp, vertical = 22.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(70.dp)
                    .shadow(9.dp, RoundedCornerShape(21.dp))
                    .clip(RoundedCornerShape(21.dp))
                    .background(Brush.verticalGradient(listOf(Color(0xFF6CCBED), Color(0xFF176A9F), Color(0xFF0B3D68))))
                    .border(1.5.dp, DialogGold, RoundedCornerShape(21.dp)),
                contentAlignment = Alignment.Center
            ) {
                Text(icon, color = Color.White, fontSize = 32.sp, fontWeight = FontWeight.Black)
            }
            Text(
                title,
                color = DialogNavy,
                fontSize = 21.sp,
                fontWeight = FontWeight.ExtraBold,
                textAlign = TextAlign.Center
            )
            Text(
                message,
                color = Color(0xFF52657A),
                fontSize = 14.sp,
                fontWeight = FontWeight.Medium,
                textAlign = TextAlign.Center,
                lineHeight = 20.sp
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Native3DDialogButton(cancelLabel, Modifier.weight(1f), false, true, onDismiss)
                Native3DDialogButton(confirmLabel, Modifier.weight(1f), destructive, confirmEnabled, onConfirm)
            }
        }
    }
}

@Composable
private fun Native3DDialogButton(
    label: String,
    modifier: Modifier,
    destructive: Boolean,
    enabled: Boolean,
    onClick: () -> Unit
) {
    val shape = RoundedCornerShape(13.dp)
    val colors = if (destructive) {
        listOf(Color(0xFFFF8B83), Color(0xFFD83B48), Color(0xFF941C32))
    } else {
        listOf(Color(0xFFFFE7A0), DialogGold, Color(0xFFAD7C25))
    }
    Box(
        modifier = modifier
            .shadow(if (enabled) 7.dp else 1.dp, shape)
            .clip(shape)
            .background(if (enabled) Brush.verticalGradient(colors) else Brush.verticalGradient(listOf(Color.LightGray, Color.Gray)))
            .border(1.dp, if (destructive) Color(0xFFFFD0CC) else Color(0xFFFFF0C4), shape)
            .clickable(enabled = enabled, onClick = onClick)
            .padding(vertical = 12.dp, horizontal = 6.dp),
        contentAlignment = Alignment.Center
    ) {
        Text(
            label,
            color = if (enabled) DialogNavy else Color.DarkGray,
            fontSize = 12.sp,
            fontWeight = FontWeight.ExtraBold,
            textAlign = TextAlign.Center
        )
    }
}
