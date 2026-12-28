package edu.shripurwade.salaryslip

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

private val Navy = Color(0xFF101D3A)
private val Gold = Color(0xFFD8B45A)
private val Ink = Color(0xFF17233F)
private val Muted = Color(0xFF9AA8C2)

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(
                primary = Gold,
                background = Navy,
                surface = Ink,
                onPrimary = Navy,
                onBackground = Color.White,
                onSurface = Color.White
            )) {
                BackupHomeScreen()
            }
        }
    }
}

@Composable
private fun BackupHomeScreen() {
    Surface(
        modifier = Modifier.fillMaxSize(),
        color = Navy
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(18.dp)
        ) {
            Spacer(Modifier.height(12.dp))
            Text(
                text = "SALARY SLIP",
                color = Gold,
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                letterSpacing = 2.sp
            )
            Text(
                text = "Secure Backup",
                color = Color.White,
                fontSize = 30.sp,
                fontWeight = FontWeight.Bold
            )
            Text(
                text = "शाळा वेतन प्रणाली • सुरक्षित बॅकअप",
                color = Muted,
                fontSize = 15.sp
            )

            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(22.dp),
                colors = CardDefaults.cardColors(containerColor = Ink)
            ) {
                Column(Modifier.padding(18.dp)) {
                    Text("Backup status", color = Gold, fontWeight = FontWeight.SemiBold)
                    Spacer(Modifier.height(8.dp))
                    Text("Not configured", color = Color.White, fontSize = 21.sp, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(5.dp))
                    Text(
                        "Google Drive जोडणी आणि encrypted backup पुढील टप्प्यात configure केले जातील.",
                        color = Muted,
                        fontSize = 13.sp
                    )
                }
            }

            ActionCard(
                title = "Connect Google Drive",
                subtitle = "Administrator च्या नोंदणीकृत Gmail खात्याद्वारे"
            )
            ActionCard(
                title = "Backup Now",
                subtitle = "Full system backup — अद्याप configure केलेले नाही"
            )
            ActionCard(
                title = "Backup History",
                subtitle = "सुरक्षित बॅकअप नोंदी येथे दिसतील"
            )
            ActionCard(
                title = "Restore Backup",
                subtitle = "Integrity check आणि Admin confirmation आवश्यक"
            )

            Spacer(Modifier.weight(1f))
            Text(
                "Package ID: edu.shripurwade.salaryslip",
                color = Muted,
                fontSize = 11.sp
            )
            Text(
                "हा प्रारंभिक UI पाया आहे; अद्याप Drive upload/restore कार्यरत नाही.",
                color = Muted,
                fontSize = 11.sp
            )
        }
    }
}

@Composable
private fun ActionCard(title: String, subtitle: String) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(containerColor = Ink)
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
            verticalArrangement = Arrangement.spacedBy(5.dp)
        ) {
            Text(title, color = Gold, fontWeight = FontWeight.Bold, fontSize = 16.sp)
            Text(subtitle, color = Muted, fontSize = 12.sp)
        }
    }
}
