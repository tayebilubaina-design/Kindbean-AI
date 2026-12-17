package com.kindbean.everywhere

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

enum class TransformationTone(
    val apiValue: String,
    val label: String,
    val shortHint: String
) {
    FRIENDLY(
        apiValue = "friendly",
        label = "Friendly",
        shortHint = "Warm, casual & approachable"
    ),
    RESPECTFUL(
        apiValue = "respectful",
        label = "Respectful",
        shortHint = "Polite & clear without blame"
    ),
    EMPATHETIC(
        apiValue = "empathetic",
        label = "Empathetic",
        shortHint = "Caring & understanding"
    ),
    CALM(
        apiValue = "calm",
        label = "Calm",
        shortHint = "Steady & de-escalating"
    ),
    PROFESSIONAL(
        apiValue = "professional",
        label = "Professional",
        shortHint = "Clear for teachers & teams"
    );

    companion object {
        fun fromApiValue(raw: String?): TransformationTone {
            val normalized = raw?.trim()?.lowercase().orEmpty()
            return entries.firstOrNull { it.apiValue == normalized } ?: EMPATHETIC
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ToneSelector(
    selectedTone: TransformationTone,
    onToneSelected: (TransformationTone) -> Unit,
    accentColor: Color,
    accentSoftColor: Color,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Text(
            text = "Choose Tone",
            fontSize = 14.sp,
            fontWeight = FontWeight.Bold,
            color = Color(0xFF1B2A35)
        )

        FlowRow(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            TransformationTone.entries.forEach { tone ->
                val isSelected = tone == selectedTone
                Surface(
                    onClick = { onToneSelected(tone) },
                    shape = RoundedCornerShape(14.dp),
                    color = if (isSelected) accentColor else Color.White,
                    border = BorderStroke(
                        width = if (isSelected) 1.5.dp else 1.dp,
                        color = if (isSelected) accentColor else Color(0xFFCDE7EA)
                    ),
                    shadowElevation = if (isSelected) 2.dp else 0.dp
                ) {
                    Text(
                        text = tone.label,
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 9.dp),
                        fontSize = 13.sp,
                        fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                        color = if (isSelected) Color.White else Color(0xFF1B2A35)
                    )
                }
            }
        }

        Surface(
            shape = RoundedCornerShape(10.dp),
            color = accentSoftColor
        ) {
            Text(
                text = "${selectedTone.label}: ${selectedTone.shortHint}",
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                fontSize = 12.sp,
                color = Color(0xFF334756)
            )
        }
    }
}
